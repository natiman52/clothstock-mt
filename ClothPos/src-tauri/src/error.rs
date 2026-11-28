use serde::Serialize;
use serde_json::Value;

#[derive(Debug, thiserror::Error)]
pub enum PosError {
    #[error("{0}")]
    Message(String),
    #[error("A local save failed. Try again.")]
    Db(#[from] rusqlite::Error),
    #[error("Could not reach ClothStock. Check the network connection.")]
    Http(#[from] reqwest::Error),
    #[error("ClothStock sent a response this terminal could not read.")]
    Json(#[from] serde_json::Error),
    #[error("This terminal could not read or write a required file.")]
    Io(#[from] std::io::Error),
}

impl PosError {
    pub fn msg(text: impl Into<String>) -> Self {
        Self::Message(text.into())
    }

    pub fn from_http_body(fallback: &str, body: &str) -> Self {
        Self::Message(client_http_message(fallback, body))
    }
}

impl Serialize for PosError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

pub type PosResult<T> = Result<T, PosError>;

fn client_http_message(fallback: &str, body: &str) -> String {
    extract_server_message(body).unwrap_or_else(|| fallback.to_string())
}

fn extract_server_message(body: &str) -> Option<String> {
    let trimmed = body.trim();
    if trimmed.is_empty() {
        return None;
    }
    if let Ok(value) = serde_json::from_str::<Value>(trimmed) {
        let message = flatten_json_message(&value);
        return sanitize_client_message(message);
    }
    sanitize_client_message(Some(trimmed.to_string()))
}

fn flatten_json_message(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.trim().to_string()),
        Value::Array(items) => {
            let parts: Vec<String> = items.iter().filter_map(flatten_json_message).collect();
            if parts.is_empty() {
                None
            } else {
                Some(parts.join(" "))
            }
        }
        Value::Object(map) => {
            for key in ["error", "detail", "message", "non_field_errors"] {
                if let Some(found) = map.get(key).and_then(flatten_json_message) {
                    return Some(found);
                }
            }
            let parts: Vec<String> = map
                .iter()
                .filter(|(key, value)| {
                    !matches!(key.as_str(), "status" | "status_code" | "statusCode")
                        && !(key.as_str() == "code" && value.is_number())
                })
                .filter_map(|(_, value)| flatten_json_message(value))
                .collect();
            if parts.is_empty() {
                None
            } else {
                Some(parts.join(" "))
            }
        }
        _ => None,
    }
}

fn sanitize_client_message(message: Option<String>) -> Option<String> {
    let text = message?.trim().to_string();
    if text.is_empty() {
        return None;
    }
    let lower = text.to_ascii_lowercase();
    if text.starts_with('{')
        || text.starts_with('[')
        || lower.contains("http 4")
        || lower.contains("http 5")
    {
        return None;
    }
    Some(text)
}

#[cfg(test)]
mod tests {
    use super::extract_server_message;

    #[test]
    fn prefers_error_string_over_raw_json() {
        let message = extract_server_message(
            r#"{"error":"Registered device was not found for an assigned store."}"#,
        )
        .unwrap();
        assert_eq!(
            message,
            "Registered device was not found for an assigned store."
        );
    }

    #[test]
    fn flattens_field_lists_without_keys() {
        let message =
            extract_server_message(r#"{"store_id":["This field is required."]}"#).unwrap();
        assert_eq!(message, "This field is required.");
    }

    #[test]
    fn ignores_status_shaped_payloads() {
        assert!(extract_server_message(r#"{"status":403}"#).is_none());
    }
}
