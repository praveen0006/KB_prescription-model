import axios, { AxiosInstance } from 'axios';
import { PrescriptionData } from '../store/prescriptionStore';

class PrescriptionAPIService {
  private apiClient: AxiosInstance;
  private baseURL: string;
  private authToken: string | null = null;

  constructor(baseURL: string = 'http://localhost:3000/v1') {
    this.baseURL = baseURL;
    this.apiClient = axios.create({
      baseURL,
      timeout: 30000,
    });
  }

  /**
   * Set authentication token
   */
  setAuthToken(token: string) {
    this.authToken = token;
    this.apiClient.defaults.headers.common['Authorization'] = `Bearer ${token}`;
  }

  /**
   * Upload prescription file for digitization
   * POST /prescriptions/digitize
   */
  async digitizePrescription(
    fileUri: string,
    fileName: string,
    fileType: 'jpg' | 'png' | 'pdf',
    languageHint?: 'en' | 'hi' | 'en+hi'
  ): Promise<{ job_id: string; status: string; estimated_seconds: number }> {
    try {
      const formData = new FormData();
      
      // Create file blob
      const file = {
        uri: fileUri,
        type: this.getFileMimeType(fileType),
        name: fileName,
      };

      // @ts-ignore - FormData.append works with this object type in React Native
      formData.append('file', file);
      if (languageHint) {
        formData.append('language_hint', languageHint);
      }

      const response = await this.apiClient.post('/prescriptions/digitize', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      return response.data;
    } catch (error: any) {
      if (error.response?.status === 400) {
        // Image quality error - synchronous validation
        throw {
          code: error.response.data.error,
          message: error.response.data.message,
          status: 400,
        };
      }
      throw error;
    }
  }

  /**
   * Get prescription job status
   * GET /prescriptions/jobs/:jobId
   */
  async getJobStatus(jobId: string): Promise<PrescriptionData> {
    try {
      const response = await this.apiClient.get(`/prescriptions/jobs/${jobId}`);
      return response.data;
    } catch (error: any) {
      if (error.response?.status === 404) {
        throw new Error('Job not found');
      }
      throw error;
    }
  }

  /**
   * Save user corrections to prescription data
   * PATCH /prescriptions/jobs/:jobId/corrections
   */
  async saveCorrections(
    jobId: string,
    corrections: Array<{
      field_name: string;
      original_value: any;
      corrected_value: any;
    }>
  ): Promise<void> {
    try {
      await this.apiClient.patch(`/prescriptions/jobs/${jobId}/corrections`, {
        corrections,
      });
    } catch (error: any) {
      console.error('Error saving corrections:', error);
      throw error;
    }
  }

  /**
   * Check health status
   * GET /health
   */
  async checkHealth(): Promise<boolean> {
    try {
      const response = await this.apiClient.get('/health');
      return response.status === 200;
    } catch (error) {
      return false;
    }
  }

  /**
   * Helper: Get MIME type from file extension
   */
  private getFileMimeType(fileType: string): string {
    const mimeTypes: Record<string, string> = {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      pdf: 'application/pdf',
    };
    return mimeTypes[fileType.toLowerCase()] || 'application/octet-stream';
  }
}

export const prescriptionAPI = new PrescriptionAPIService(
  process.env.REACT_APP_API_URL || 'http://localhost:3000/v1'
);

export default prescriptionAPI;
