import React, { useEffect } from 'react';
import {
  View,
  StyleSheet,
  ActivityIndicator,
  Text,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { usePrescriptionStore } from '../store/prescriptionStore';
import { usePollingMechanism } from '../hooks/usePollingMechanism';

interface PollingScreenProps {
  jobId: string;
  onComplete?: () => void;
  onFailed?: (error: string) => void;
  onTimeout?: () => void;
}

export const PollingScreen: React.FC<PollingScreenProps> = ({
  jobId,
  onComplete,
  onFailed,
  onTimeout,
}) => {
  const store = usePrescriptionStore();
  const { startPolling, isPolling, pollCount, prescriptionData } =
    usePollingMechanism(jobId);

  useEffect(() => {
    startPolling();
  }, [jobId, startPolling]);

  useEffect(() => {
    if (!prescriptionData) return;

    if (prescriptionData.status === 'completed') {
      onComplete?.();
    } else if (prescriptionData.status === 'failed') {
      onFailed?.(prescriptionData.error_message || 'Processing failed');
    }
  }, [prescriptionData?.status, onComplete, onFailed]);

  if (store.errorMessage?.includes('taking longer')) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorTitle}>Processing Stalled</Text>
        <Text style={styles.errorMessage}>{store.errorMessage}</Text>
        
        <View style={styles.buttonContainer}>
          <TouchableOpacity
            style={[styles.button, styles.retryButton]}
            onPress={() => {
              store.setErrorMessage(null);
              store.reset();
              onTimeout?.();
            }}
          >
            <Text style={styles.buttonText}>🔄 Retry Digitization</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.button, styles.manualButton]}
            onPress={() => {
              store.reset();
              onTimeout?.();
            }}
          >
            <Text style={styles.buttonText}>✏️ Manual Entry Form</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <ActivityIndicator size="large" color="#0066FF" />
        <Text style={styles.title}>Processing Prescription</Text>
        <Text style={styles.subtitle}>Poll #{pollCount}</Text>
        
        {prescriptionData && (
          <ScrollView style={styles.statusBox}>
            <Text style={styles.statusLabel}>Job ID: {prescriptionData.job_id}</Text>
            <Text style={styles.statusLabel}>
              Status: {prescriptionData.status}
            </Text>
            {prescriptionData.processing_ms > 0 && (
              <Text style={styles.statusLabel}>
                Processing Time: {prescriptionData.processing_ms}ms
              </Text>
            )}
          </ScrollView>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingHorizontal: 16,
  },
  content: {
    alignItems: 'center',
    gap: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    color: '#000',
  },
  subtitle: {
    fontSize: 14,
    color: '#666',
  },
  statusBox: {
    marginTop: 20,
    padding: 12,
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
    maxHeight: 200,
  },
  statusLabel: {
    fontSize: 12,
    color: '#333',
    marginBottom: 8,
    fontFamily: 'monospace',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingHorizontal: 16,
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#d32f2f',
    marginBottom: 12,
  },
  errorMessage: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  buttonContainer: {
    width: '100%',
    gap: 12,
  },
  button: {
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryButton: {
    backgroundColor: '#0066FF',
  },
  manualButton: {
    backgroundColor: '#666',
  },
  buttonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
});

export default PollingScreen;
