use std::fs;
use std::path::PathBuf;

use serde::Serialize;

use crate::errors::AppError;

#[cfg(windows)]
const DPAPI_ENTROPY: &[u8] = b"DobleXManager::DPAPI::v2::SecureVault";
const VAULT_HEADER_DPAPI: &[u8] = b"DXV2D";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultSecurityStatus {
    pub dpapi_available: bool,
    pub platform: String,
    pub stored_entries: usize,
    pub policy_summary: String,
}

/// Encrypted credential vault backed strictly by Windows DPAPI (`CryptProtectData` /
/// `CryptUnprotectData` scoped to the current Windows user).
///
/// Security guarantees:
/// - Zero plaintext secrets in SQLite, logs, exports, or IPC events.
/// - Zero weak XOR or obfuscation fallbacks on non-Windows platforms: fails closed.
/// - Plaintext byte buffers are explicitly zeroized before being dropped.
/// - Does NOT store Roblox passwords or `.ROBLOSECURITY` session cookies; reserved
///   exclusively for legitimate OAuth 2.0 tokens when configured by the user.
pub struct CredentialVault {
    vault_dir: PathBuf,
}

impl CredentialVault {
    pub fn new(vault_dir: PathBuf) -> Result<Self, AppError> {
        fs::create_dir_all(&vault_dir).map_err(|err| {
            AppError::Credential(format!(
                "No se pudo crear el directorio de bóveda segura: {}",
                err
            ))
        })?;
        Ok(Self { vault_dir })
    }

    pub fn security_status(&self) -> VaultSecurityStatus {
        let stored_entries = fs::read_dir(&self.vault_dir)
            .map(|rd| {
                rd.filter_map(|e| e.ok())
                    .filter(|e| {
                        e.path()
                            .extension()
                            .and_then(|ext| ext.to_str())
                            .map(|ext| ext.eq_ignore_ascii_case("bin"))
                            .unwrap_or(false)
                    })
                    .count()
            })
            .unwrap_or(0);

        VaultSecurityStatus {
            dpapi_available: cfg!(windows),
            platform: std::env::consts::OS.to_string(),
            stored_entries,
            policy_summary: if cfg!(windows) {
                "Windows DPAPI activo (CryptProtectData por usuario actual, sin fallback XOR)."
                    .to_string()
            } else {
                "DPAPI no disponible en esta plataforma; la bóveda falla de forma segura sin almacenar secretos."
                    .to_string()
            },
        }
    }

    fn secret_path(&self, credential_ref: &str) -> Result<PathBuf, AppError> {
        let clean = validate_credential_ref(credential_ref)?;
        Ok(self.vault_dir.join(format!("{}.bin", clean)))
    }

    pub fn store_secret(&self, credential_ref: &str, secret: &str) -> Result<(), AppError> {
        if secret.trim().is_empty() {
            return Err(AppError::Validation("El secreto no puede estar vacío".into()));
        }
        let path = self.secret_path(credential_ref)?;
        let mut plain_bytes = secret.as_bytes().to_vec();
        let protected = protect_bytes(&plain_bytes);
        plain_bytes.fill(0);
        let protected = protected?;

        let tmp_path = path.with_extension("bin.tmp");
        fs::write(&tmp_path, &protected).map_err(|err| {
            let _ = fs::remove_file(&tmp_path);
            AppError::Credential(format!("No se pudo escribir archivo temporal cifrado: {}", err))
        })?;
        fs::rename(&tmp_path, &path).map_err(|err| {
            let _ = fs::remove_file(&tmp_path);
            AppError::Credential(format!("No se pudo confirmar archivo cifrado en bóveda: {}", err))
        })?;
        Ok(())
    }

    pub fn load_secret(&self, credential_ref: &str) -> Result<String, AppError> {
        let path = self.secret_path(credential_ref)?;
        let raw = fs::read(&path).map_err(|err| {
            AppError::Credential(format!(
                "No se encontró la credencial protegida en bóveda: {}",
                err
            ))
        })?;
        let mut plain = unprotect_bytes(&raw)?;
        let text = String::from_utf8(plain.clone()).map_err(|_| {
            AppError::Credential("La credencial descifrada no contiene UTF-8 válido".into())
        });
        plain.fill(0);
        text
    }

    pub fn delete_secret(&self, credential_ref: &str) -> Result<(), AppError> {
        let path = self.secret_path(credential_ref)?;
        if path.exists() {
            // Overwrite with zeroes before unlinking to minimize disk residue.
            if let Ok(meta) = fs::metadata(&path) {
                let len = (meta.len() as usize).min(64 * 1024);
                let _ = fs::write(&path, vec![0u8; len]);
            }
            fs::remove_file(&path).map_err(|err| {
                AppError::Credential(format!(
                    "No se pudo eliminar la credencial de la bóveda: {}",
                    err
                ))
            })?;
        }
        Ok(())
    }

    pub fn has_secret(&self, credential_ref: &str) -> bool {
        self.secret_path(credential_ref)
            .map(|p| p.exists())
            .unwrap_or(false)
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
        let slice = std::slice::from_raw_parts_mut(data_out.pbData, data_out.cbData as usize);
        let vec = slice.to_vec();
        slice.fill(0);
        LocalFree(data_out.pbData as *mut core::ffi::c_void);
        vec
    };

    Ok(plain)
}

#[cfg(not(windows))]
fn protect_bytes(_plain: &[u8]) -> Result<Vec<u8>, AppError> {
    Err(AppError::Credential(
        "Cifrado seguro no disponible en esta plataforma: DobleXManager requiere Windows DPAPI y no utiliza fallbacks inseguros."
            .into(),
    ))
}

#[cfg(not(windows))]
fn unprotect_bytes(_raw: &[u8]) -> Result<Vec<u8>, AppError> {
    Err(AppError::Credential(
        "Descifrado seguro no disponible en esta plataforma: DobleXManager requiere Windows DPAPI."
            .into(),
    ))
}

#[cfg(test)]
mod tests {
    use super::{validate_credential_ref, CredentialVault};

    #[test]
    fn rejects_path_traversal_in_credential_ref() {
        assert!(validate_credential_ref("../evil").is_err());
        assert!(validate_credential_ref("acc/123").is_err());
        assert!(validate_credential_ref("").is_err());
        assert!(validate_credential_ref("oauth_123-ok").is_ok());
    }

    #[test]
    fn fails_closed_without_dpapi_on_non_windows_and_roundtrips_on_windows() {
        let dir = std::env::temp_dir().join(format!("dx_vault_test_{}", uuid::Uuid::new_v4()));
        let vault = CredentialVault::new(dir.clone()).expect("vault init");

        #[cfg(windows)]
        {
            let secret = "oauth_test_token_value_1234567890";
            vault
                .store_secret("oauth_1001", secret)
                .expect("store secret");
            assert!(vault.has_secret("oauth_1001"));
            let loaded = vault.load_secret("oauth_1001").expect("load secret");
            assert_eq!(loaded, secret);
            vault.delete_secret("oauth_1001").expect("delete secret");
            assert!(!vault.has_secret("oauth_1001"));
        }

        #[cfg(not(windows))]
        {
            assert!(vault.store_secret("oauth_1001", "secret").is_err());
            assert!(!vault.security_status().dpapi_available);
        }

        let _ = std::fs::remove_dir_all(dir);
    }
}
