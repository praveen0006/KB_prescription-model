import { useEffect, useRef, useCallback } from 'react';
import { usePrescriptionStore } from '../store/prescriptionStore';
import prescriptionAPI from '../services/prescriptionAPI';

const POLLING_INTERVAL = 2000; // 2 seconds
const MAX_POLLING_DURATION = 30000; // 30 seconds
const MAX_POLLING_CYCLES = 15;

/**
 * Hook for managing prescription job polling
 */
export const usePollingMechanism = (jobId: string | null) => {
  const pollingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const store = usePrescriptionStore();

  const stopPolling = useCallback(() => {
    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current);
      pollingIntervalRef.current = null;
    }
    store.setIsPolling(false);
  }, [store]);

  const handlePollingTimeout = useCallback(() => {
    stopPolling();
    store.setErrorMessage(
      'Your prescription is taking longer than usual to process. You can verify your connection and try again, or enter your medications manually.'
    );
  }, [stopPolling, store]);

  const pollJobStatus = useCallback(async () => {
    if (!jobId) return;

    try {
      const data = await prescriptionAPI.getJobStatus(jobId);
      store.setPrescriptionData(data);
      store.incrementPollCount();

      // Check if job is complete
      if (data.status === 'completed' || data.status === 'failed') {
        stopPolling();
        return;
      }

      // Check timeout
      const elapsedTime = Date.now() - (store.pollingStartTime || Date.now());
      if (
        elapsedTime > MAX_POLLING_DURATION ||
        store.pollCount >= MAX_POLLING_CYCLES
      ) {
        handlePollingTimeout();
        return;
      }
    } catch (error: any) {
      console.error('Polling error:', error);
      store.setErrorMessage('Failed to fetch job status. Retrying...');
    }
  }, [jobId, store, stopPolling, handlePollingTimeout]);

  const startPolling = useCallback(() => {
    if (!jobId) return;

    store.setIsPolling(true);
    store.setPollingStartTime(Date.now());
    store.incrementPollCount(); // First poll immediately

    // Poll immediately
    pollJobStatus();

    // Set interval for subsequent polls
    pollingIntervalRef.current = setInterval(pollJobStatus, POLLING_INTERVAL);
  }, [jobId, store, pollJobStatus]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
      }
    };
  }, []);

  return {
    startPolling,
    stopPolling,
    isPolling: store.isPolling,
    pollCount: store.pollCount,
    prescriptionData: store.prescriptionData,
  };
};

export default usePollingMechanism;
