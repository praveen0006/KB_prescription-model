/**
 * Utility functions for the frontend
 */

import RNFS from 'react-native-fs';

/**
 * Clear local cache for prescription images
 */
export async function clearPrescriptionCache(): Promise<void> {
  try {
    const cacheDir = `${RNFS.CachesDirectoryPath}/prescriptions`;
    const exists = await RNFS.exists(cacheDir);
    
    if (exists) {
      await RNFS.unlink(cacheDir);
      console.log('✓ Prescription cache cleared');
    }
  } catch (error) {
    console.error('Error clearing cache:', error);
  }
}

/**
 * Delete single file from cache
 */
export async function deleteFile(filePath: string): Promise<void> {
  try {
    const exists = await RNFS.exists(filePath);
    if (exists) {
      await RNFS.unlink(filePath);
    }
  } catch (error) {
    console.error('Error deleting file:', error);
  }
}

/**
 * Validate file size
 */
export function validateFileSize(fileSizeBytes: number, maxSizeMB: number = 20): boolean {
  const maxSizeBytes = maxSizeMB * 1024 * 1024;
  return fileSizeBytes <= maxSizeBytes;
}

/**
 * Format bytes to readable size
 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
}

/**
 * Get file extension
 */
export function getFileExtension(fileName: string): string {
  return fileName.split('.').pop()?.toLowerCase() || '';
}

/**
 * Validate file type
 */
export function isValidFileType(fileName: string, allowedTypes: string[] = ['jpg', 'png', 'pdf']): boolean {
  const ext = getFileExtension(fileName);
  return allowedTypes.includes(ext);
}
