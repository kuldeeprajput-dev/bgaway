use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("Unsupported file type: .{0}. Please use PNG, JPG, or WebP.")]
    UnsupportedFormat(String),

    #[error("File not found: {0}")]
    FileNotFound(String),

    #[error("Couldn't read the file: {0}")]
    Io(String),

    #[error("Couldn't decode the {0}. The file may be corrupted.")]
    DecodeFailed(String),

    #[error("Couldn't encode the result image: {0}")]
    EncodeFailed(String),

    #[error(
        "This model isn't installed. Try picking a different one from the dropdown, or reinstall bgaway to restore it. (Expected file: {0})"
    )]
    ModelMissing(String),

    #[error("The AI model failed to load: {0}")]
    ModelLoadFailed(String),

    #[error("Background removal failed: {0}")]
    InferenceFailed(String),

    #[error("Cancelled.")]
    Cancelled,
}

impl serde::Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}
