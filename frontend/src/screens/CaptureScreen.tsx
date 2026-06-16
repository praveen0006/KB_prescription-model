import React, { useState, useRef } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Text,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { RNCamera } from 'react-native-camera';
import { usePrescriptionStore } from '../store/prescriptionStore';
import prescriptionAPI from '../services/prescriptionAPI';
import { usePollingMechanism } from '../hooks/usePollingMechanism';

interface CaptureScreenProps {
  onCapture?: (jobId: string) => void;
  onError?: (error: string) => void;
}

export const CaptureScreen: React.FC<CaptureScreenProps> = ({
  onCapture,
  onError,
}) => {
  const cameraRef = useRef<RNCamera | null>(null);
  const [loading, setLoading] = useState(false);
  const store = usePrescriptionStore();

  const handleCapture = async () => {
    if (!cameraRef.current) return;

    try {
      setLoading(true);
      
      // Take picture
      const data = await cameraRef.current.takePictureAsync({
        quality: 0.8,
        base64: false,
        skipProcessing: false,
      });

      // Upload to backend
      const result = await prescriptionAPI.digitizePrescription(
        data.uri,
        `prescription_${Date.now()}.jpg`,
        'jpg',
        'en+hi'
      );

      // Start polling
      store.setPrescriptionData({
        job_id: result.job_id,
        status: 'queued',
        patient_name: null,
        doctor_name: null,
        hospital_name: null,
        date: null,
        medications: [],
        notes: null,
        confidence_score: 0,
        review_required: false,
        llm_provider_used: 'groq',
        processing_ms: 0,
      });

      onCapture?.(result.job_id);
    } catch (error: any) {
      // Handle synchronous image quality errors
      if (error.code === 'IMAGE_TOO_BLURRY') {
        Alert.alert(
          'Image Too Blurry',
          'Your prescription image is too blurry. Please capture a clearer photo.',
          [{ text: 'Try Again', onPress: () => {} }]
        );
        onError?.('Image too blurry');
      } else if (error.code === 'LOW_CONTRAST') {
        Alert.alert(
          'Low Contrast',
          'Your prescription image has low contrast. Please try again with better lighting.',
          [{ text: 'Try Again', onPress: () => {} }]
        );
        onError?.('Low contrast');
      } else {
        Alert.alert('Error', error.message || 'Failed to process prescription');
        onError?.(error.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleUploadFromGallery = async () => {
    // TODO: Implement image picker
    Alert.alert('Upload Image', 'Image picker to be implemented');
  };

  return (
    <View style={styles.container}>
      <RNCamera
        ref={cameraRef}
        style={styles.preview}
        type={RNCamera.Constants.Type.back}
        flashMode={RNCamera.Constants.FlashMode.auto}
        captureAudio={false}
      />

      <View style={styles.controlsContainer}>
        <TouchableOpacity
          style={[styles.button, styles.uploadButton]}
          onPress={handleUploadFromGallery}
          disabled={loading}
        >
          <Text style={styles.buttonText}>📁 Upload from Gallery</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.button, styles.captureButton]}
          onPress={handleCapture}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator size="large" color="#fff" />
          ) : (
            <Text style={styles.buttonText}>📷 Take Photo</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  preview: {
    flex: 1,
  },
  controlsContainer: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingBottom: 32,
    paddingTop: 16,
    backgroundColor: '#000',
    gap: 12,
  },
  button: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureButton: {
    backgroundColor: '#0066FF',
  },
  uploadButton: {
    backgroundColor: '#666',
  },
  buttonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
});

export default CaptureScreen;
