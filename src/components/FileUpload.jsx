// src/components/FileUpload.jsx
import React, { useState, useRef } from 'react';
import './FileUpload.css';

const FileUpload = ({ onFileUploaded, onFileRemoved, supportedFormats }) => {
  const [uploadedFile, setUploadedFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState(null);
  const fileInputRef = useRef(null);

  const handleFileSelect = async (event) => {
    const file = event.target.files[0];
    
    if (!file) return;

    setError(null);
    setIsUploading(true);

    try {
      // Call parent callback with file
      await onFileUploaded(file);
      
      setUploadedFile({
        name: file.name,
        size: file.size,
        type: file.type
      });
    } catch (err) {
      setError(err.message || 'Failed to upload file');
      setUploadedFile(null);
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemoveFile = () => {
    setUploadedFile(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (onFileRemoved) {
      onFileRemoved();
    }
  };

  const handleButtonClick = () => {
    fileInputRef.current?.click();
  };

  const formatFileSize = (bytes) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  };

  return (
    <div className="file-upload-container">
      <input
        ref={fileInputRef}
        type="file"
        accept={supportedFormats?.join(',') || '.txt,.pdf,.doc,.docx'}
        onChange={handleFileSelect}
        style={{ display: 'none' }}
      />

      {!uploadedFile ? (
        <div className="upload-area">
          <button
            className="upload-button"
            onClick={handleButtonClick}
            disabled={isUploading}
          >
            {isUploading ? (
              <>
                <span className="icon">⏳</span>
                <span>Processing...</span>
              </>
            ) : (
              <>
                <span className="icon">�</span>
                <span>Upload Document</span>
              </>
            )}
          </button>
          <p className="upload-hint">
            Upload a document to ask questions about it
          </p>
          <p className="upload-formats">
            Supported: {supportedFormats?.join(', ') || '.txt, .pdf, .doc, .docx'}
          </p>
        </div>
      ) : (
        <div className="file-info">
          <div className="file-details">
            <span className="file-icon">📄</span>
            <div className="file-text">
              <div className="file-name">{uploadedFile.name}</div>
              <div className="file-size">{formatFileSize(uploadedFile.size)}</div>
            </div>
          </div>
          <button className="remove-button" onClick={handleRemoveFile} title="Remove file">
            ✕
          </button>
        </div>
      )}

      {error && (
        <div className="error-message">
          <span className="error-icon">⚠️</span>
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};

export default FileUpload;
