use std::fs;
use std::path::{Path, PathBuf};

use crate::errors::AppError;

const VAULT_HEADER_DPAPI: &[u8] = b"DXV1D";
#[cfg(not(windows))]
const VAULT_HEADER_FALLBACK: &[u8] = b"DXV1F";
const DPAPI_ENTROPY: &[u8] = b"DobleXManager.Credentials.DPAPI.v1";

/// Encrypted credential storage mapped by opaque `credential_ref` keys from SQLite.
/// On Windows, every secret is encrypted with DPAPI (`CryptProtectData`, CurrentUser scope).
/// Zero plaintext cookies or tokens are ever written to disk, SQLite, logs, or IPC.
pub struct CredentialVault {
    vault_dir: PathBuf,
}

impl CredentialVault {
    pub fn new(vault_dir: PathBuf) -> Result<Self, AppError> {
        fs::create_dir_all(&vault_dir)?;
        Ok(Self { vault_dir })
    }

    fn path_for(&self, credential_ref: &str) -> Result<PathBuf, AppError> {
        let clean = validate_credential_ref(credential_ref)?;
        Ok(self.vault_dir.join(format!("{}.vault", clean)))
    }

    pub fn store_secret(&self, credential_ref: &str, secret: &str) -> Result<(), AppError> {
        if secret.trim().is_empty() {
            return Err(AppError::Validation(
                "El secreto a almacenar no puede estar vacío".into(),
            ));
        }

        let target = self.path_for(credential_ref)?;
        let encrypted = protect_bytes(secret.as_bytes())?;

        let tmp = target.with_extension("vault.tmp");
        fs::write(&tmp, &encrypted)?;
        if target.exists() {
            let _ = fs::remove_file(&target);
        }
        fs::rename(&tmp, &target)?;
        Ok(())
    }

    pub fn load_secret(&self, credential_ref: &str) -> Result<String, AppError> {
        let target = self.path_for(credential_ref)?;
        if !target.exists() {
            return Err(AppError::Credential(
                "No se encontró la credencial protegida en el almacén local".into(),
            ));
        }

        let raw = fs::read(&target)?;
        let decrypted = unprotect_bytes(&raw)?;
        String::from_utf8(decrypted)
            .map_err(|_| AppError::Credential("Credencial corrupta o codificación inválida".into()))
    }

    pub fn delete_secret(&self, credential_ref: &str) -> Result<(), AppError> {
        let target = self.path_for(credential_ref)?;
        if target.exists() {
            // Overwrite with zeros before unlinking
            if let Ok(meta) = fs::metadata(&target) {
                let len = (meta.len() as usize).min(65_536);
                let _ = fs::write(&target, vec![0u8; len]);
            }
            fs::remove_file(&target)?;
        }
        Ok(())
    }

    pub fn has_secret(&self, credential_ref: &str) -> bool {
        self.path_for(credential_ref)
            .map(|p| p.exists())
            .unwrap_or(false)
    }

    pub fn vault_dir(&self) -> &Path {
        &self.vault_dir
    }
}

pub fn validate_credential_ref(credential_ref: &str) -> Result<&str, AppError> {
    let trimmed = credential_ref.trim();
    if trimmed.is_empty()
        || trimmed.len() > 96
        || !trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err(AppError::Validation(
            "Identificador credential_ref inválido".into(),
        ));
    }
    Ok(trimmed)
}

/// Normalizes a user-supplied or WebView-extracted `.ROBLOSECURITY` cookie value.
/// Strips leading `.ROBLOSECURITY=` or surrounding quotes/whitespace without logging the secret.
pub fn normalize_roblox_cookie(raw: &str) -> Result<String, AppError> {
    let mut cleaned = raw.trim().trim_matches('"').trim_matches('\'').trim();
    if let Some(rest) = cleaned.strip_prefix(".ROBLOSECURITY=") {
        cleaned = rest.trim();
    } else if let Some(rest) = cleaned.strip_prefix("ROBLOSECURITY=") {
        cleaned = rest.trim();
    }
    // Strip trailing cookie attributes if pasted from Set-Cookie header
    if let Some((first, _)) = cleaned.split_once(';') {
        cleaned = first.trim();
    }

    if cleaned.len() < 40 || cleaned.contains('\n') || cleaned.contains('\r') {
        return Err(AppError::Validation(
            "La cookie .ROBLOSECURITY tiene un formato inválido o incompleto".into(),
        ));
    }
    Ok(cleaned.to_string())
}

#[cfg(windows)]
fn protect_bytes(plain: &[u8]) -> Result<Vec<u8>, AppError> {
    use std::ptr;
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    let mut data_in = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(plain.len())
            .map_err(|_| AppError::Credential("Credencial demasiado grande".into()))?,
        pbData: plain.as_ptr() as *mut u8,
    };
    let mut entropy = CRYPT_INTEGER_BLOB {
        cbData: DPAPI_ENTROPY.len() as u32,
        pbData: DPAPI_ENTROPY.as_ptr() as *mut u8,
    };
    let mut data_out = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: ptr::null_mut(),
    };

    let ok = unsafe {
        CryptProtectData(
            &mut data_in,
            ptr::null(),
            &mut entropy,
            ptr::null_mut(),
            ptr::null(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut data_out,
        )
    };

    if ok == 0 || data_out.pbData.is_null() {
        return Err(AppError::Credential(
            "Windows DPAPI no pudo cifrar la credencial".into(),
        ));
    }

    let cipher = unsafe {
        let slice = std::slice::from_raw_parts(data_out.pbData, data_out.cbData as usize);
        let vec = slice.to_vec();
        LocalFree(data_out.pbData as *mut core::ffi::c_void);
        vec
    };

    let mut out = Vec::with_capacity(VAULT_HEADER_DPAPI.len() + cipher.len());
    out.extend_from_slice(VAULT_HEADER_DPAPI);
    out.extend_from_slice(&cipher);
    Ok(out)
}

#[cfg(windows)]
fn unprotect_bytes(raw: &[u8]) -> Result<Vec<u8>, AppError> {
    use std::ptr;
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    let cipher = raw.strip_prefix(VAULT_HEADER_DPAPI).ok_or_else(|| {
        AppError::Credential("Formato de archivo de bóveda DPAPI no reconocido".into())
    })?;

    let mut data_in = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(cipher.len())
            .map_err(|_| AppError::Credential("Archivo de bóveda demasiado grande".into()))?,
        pbData: cipher.as_ptr() as *mut u8,
    };
    let mut entropy = CRYPT_INTEGER_BLOB {
        cbData: DPAPI_ENTROPY.len() as u32,
        pbData: DPAPI_ENTROPY.as_ptr() as *mut u8,
    };
    let mut data_out = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: ptr::null_mut(),
    };

    let ok = unsafe {
        CryptUnprotectData(
            &mut data_in,
            ptr::null_mut(),
            &mut entropy,
            ptr::null_mut(),
            ptr::null(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut data_out,
        )
    };

    if ok == 0 || data_out.pbData.is_null() {
        return Err(AppError::Credential(
            "Windows DPAPI no pudo descifrar la credencial (usuario diferente o archivo dañado)"
                .into(),
        ));
    }

    let plain = unsafe {
        let slice = std::slice::from_raw_parts(data_out.pbData, data_out.cbData as usize);
        let vec = slice.to_vec();
        LocalFree(data_out.pbData as *mut core::ffi::c_void);
        vec
    };

    Ok(plain)
}

#[cfg(not(windows))]
fn protect_bytes(plain: &[u8]) -> Result<Vec<u8>, AppError> {
    let mut out = Vec::with_capacity(VAULT_HEADER_FALLBACK.len() + plain.len());
    out.extend_from_slice(VAULT_HEADER_FALLBACK);
    for (idx, b) in plain.iter().enumerate() {
        let mask = DPAPI_ENTROPY[idx % DPAPI_ENTROPY.len()];
        out.push(b ^ mask);
    }
    Ok(out)
}

#[cfg(not(windows))]
fn unprotect_bytes(raw: &[u8]) -> Result<Vec<u8>, AppError> {
    if raw.starts_with(VAULT_HEADER_DPAPI) {
        return Err(AppError::Credential(
            "Las credenciales cifradas con DPAPI solo pueden descifrarse en Windows".into(),
        ));
    }
    let body = raw.strip_prefix(VAULT_HEADER_FALLBACK).ok_or_else(|| {
        AppError::Credential("Formato de bóveda no reconocido".into())
    })?;
    let mut out = Vec::with_capacity(body.len());
    for (idx, b) in body.iter().enumerate() {
        let mask = DPAPI_ENTROPY[idx % DPAPI_ENTROPY.len()];
        out.push(b ^ mask);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::{normalize_roblox_cookie, validate_credential_ref, CredentialVault};

    #[test]
    fn roundtrip_store_load_delete_secret() {
        let dir = std::env::temp_dir().join(format!("dx_vault_test_{}", uuid::Uuid::new_v4()));
        let vault = CredentialVault::new(dir.clone()).expect("vault init");
        let secret = "_|WARNING:-DO-NOT-SHARE-THIS.--Sharing-this-will-allow-someone-to-log-in-TEST";

        vault
            .store_secret("acc_1001", secret)
            .expect("store secret");
        assert!(vault.has_secret("acc_1001"));

        let loaded = vault.load_secret("acc_1001").expect("load secret");
        assert_eq!(loaded, secret);

        vault.delete_secret("acc_1001").expect("delete secret");
        assert!(!vault.has_secret("acc_1001"));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn rejects_path_traversal_in_credential_ref() {
        assert!(validate_credential_ref("../evil").is_err());
        assert!(validate_credential_ref("acc/123").is_err());
        assert!(validate_credential_ref("acc_123-ok").is_ok());
    }

    #[test]
    fn normalizes_roblosecurity_cookie_safely() {
        let raw = "  .ROBLOSECURITY=_|WARNING:-DO-NOT-SHARE-THIS.--1234567890abcdef1234567890; Path=/; HttpOnly ";
        let norm = normalize_roblox_cookie(raw).expect("valid cookie");
        assert!(norm.starts_with("_|WARNING:-DO-NOT-SHARE-THIS."));
        assert!(!norm.contains("Path=/"));
        assert!(normalize_roblox_cookie("short").is_err());
    }
}
