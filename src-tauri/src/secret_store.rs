//! Per-user OS-level secret encryption using Windows DPAPI (`CryptProtectData` / `CryptUnprotectData`).
//! Zero external crates required. Encrypted values are prefixed with `dpapi:<hex>` so legacy
//! plaintext keys in `settings.json` are transparently migrated on load/save without losing keys.

const DPAPI_PREFIX: &str = "dpapi:";

fn hex_encode(bytes: &[u8]) -> String {
    let mut s = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        s.push_str(&format!("{:02x}", b));
    }
    s
}

fn hex_decode(hex: &str) -> Option<Vec<u8>> {
    if hex.len() % 2 != 0 {
        return None;
    }
    let mut out = Vec::with_capacity(hex.len() / 2);
    let bytes = hex.as_bytes();
    for i in (0..bytes.len()).step_by(2) {
        let pair = std::str::from_utf8(&bytes[i..i + 2]).ok()?;
        let val = u8::from_str_radix(pair, 16).ok()?;
        out.push(val);
    }
    Some(out)
}

#[cfg(target_os = "windows")]
mod win_dpapi {
    use std::ptr;

    #[repr(C)]
    struct DataBlob {
        cb_data: u32,
        pb_data: *mut u8,
    }

    const CRYPTPROTECT_UI_FORBIDDEN: u32 = 0x1;

    #[link(name = "crypt32")]
    extern "system" {
        fn CryptProtectData(
            p_data_in: *const DataBlob,
            sz_data_descr: *const u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *mut std::ffi::c_void,
            p_prompt_struct: *mut std::ffi::c_void,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;

        fn CryptUnprotectData(
            p_data_in: *const DataBlob,
            ppsz_data_descr: *mut *mut u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *mut std::ffi::c_void,
            p_prompt_struct: *mut std::ffi::c_void,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn LocalFree(h_mem: *mut std::ffi::c_void) -> *mut std::ffi::c_void;
    }

    pub fn encrypt(plain: &[u8]) -> Option<Vec<u8>> {
        let mut in_buf = plain.to_vec();
        let in_blob = DataBlob {
            cb_data: in_buf.len() as u32,
            pb_data: in_buf.as_mut_ptr(),
        };
        let mut out_blob = DataBlob {
            cb_data: 0,
            pb_data: ptr::null_mut(),
        };
        let ok = unsafe {
            CryptProtectData(
                &in_blob,
                ptr::null(),
                ptr::null(),
                ptr::null_mut(),
                ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok == 0 || out_blob.pb_data.is_null() {
            return None;
        }
        let slice = unsafe { std::slice::from_raw_parts(out_blob.pb_data, out_blob.cb_data as usize) };
        let res = slice.to_vec();
        unsafe {
            LocalFree(out_blob.pb_data as *mut std::ffi::c_void);
        }
        Some(res)
    }

    pub fn decrypt(cipher: &[u8]) -> Option<Vec<u8>> {
        let mut in_buf = cipher.to_vec();
        let in_blob = DataBlob {
            cb_data: in_buf.len() as u32,
            pb_data: in_buf.as_mut_ptr(),
        };
        let mut out_blob = DataBlob {
            cb_data: 0,
            pb_data: ptr::null_mut(),
        };
        let ok = unsafe {
            CryptUnprotectData(
                &in_blob,
                ptr::null_mut(),
                ptr::null(),
                ptr::null_mut(),
                ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok == 0 || out_blob.pb_data.is_null() {
            return None;
        }
        let slice = unsafe { std::slice::from_raw_parts(out_blob.pb_data, out_blob.cb_data as usize) };
        let res = slice.to_vec();
        unsafe {
            LocalFree(out_blob.pb_data as *mut std::ffi::c_void);
        }
        Some(res)
    }
}

/// Encrypts a non-empty secret string for storage on disk (`dpapi:<hex>`).
/// Already-encrypted strings and empty strings are preserved cleanly.
pub fn protect_secret(value: &str) -> String {
    let trimmed = value.trim();
    if trimmed.is_empty() || trimmed.starts_with(DPAPI_PREFIX) {
        return trimmed.to_string();
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(enc) = win_dpapi::encrypt(trimmed.as_bytes()) {
            return format!("{}{}", DPAPI_PREFIX, hex_encode(&enc));
        }
    }
    trimmed.to_string()
}

/// Decrypts a stored secret string. Transparently returns legacy plaintext values untouched
/// so existing `settings.json` files migrate smoothly without losing user API keys.
pub fn unprotect_secret(stored: &str) -> String {
    let trimmed = stored.trim();
    if let Some(hex) = trimmed.strip_prefix(DPAPI_PREFIX) {
        #[cfg(target_os = "windows")]
        {
            if let Some(bytes) = hex_decode(hex) {
                if let Some(plain) = win_dpapi::decrypt(&bytes) {
                    if let Ok(s) = String::from_utf8(plain) {
                        return s;
                    }
                }
            }
        }
        return String::new();
    }
    trimmed.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_and_plaintext_passthrough() {
        assert_eq!(protect_secret(""), "");
        assert_eq!(unprotect_secret("legacy-plain-key"), "legacy-plain-key");
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn dpapi_roundtrip_encrypts_and_decrypts() {
        let secret = "sk-test-cutcraft-secret-12345";
        let protected = protect_secret(secret);
        assert!(protected.starts_with(DPAPI_PREFIX));
        assert!(!protected.contains(secret));
        let restored = unprotect_secret(&protected);
        assert_eq!(restored, secret);
    }
}
