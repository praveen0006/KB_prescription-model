import create from 'zustand';

export interface Medication {
  medicine_name: string;
  dosage: string | null;
  frequency: string | null;
  duration: string | null;
  db_matched: boolean;
}

export interface PrescriptionData {
  job_id: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  patient_name: string | null;
  doctor_name: string | null;
  hospital_name: string | null;
  date: string | null;
  medications: Medication[];
  notes: string | null;
  confidence_score: number;
  review_required: boolean;
  llm_provider_used: string;
  processing_ms: number;
  error_message?: string;
}

export interface PollingState {
  prescriptionData: PrescriptionData | null;
  isPolling: boolean;
  pollCount: number;
  errorMessage: string | null;
  pollingStartTime: number | null;
}

interface PrescriptionStore extends PollingState {
  // Actions
  setPrescriptionData: (data: PrescriptionData) => void;
  setIsPolling: (isPolling: boolean) => void;
  incrementPollCount: () => void;
  setErrorMessage: (message: string | null) => void;
  setPollingStartTime: (time: number | null) => void;
  reset: () => void;
}

const initialState: PollingState = {
  prescriptionData: null,
  isPolling: false,
  pollCount: 0,
  errorMessage: null,
  pollingStartTime: null,
};

export const usePrescriptionStore = create<PrescriptionStore>((set) => ({
  ...initialState,
  
  setPrescriptionData: (data) => set({ prescriptionData: data }),
  setIsPolling: (isPolling) => set({ isPolling }),
  incrementPollCount: () =>
    set((state) => ({ pollCount: state.pollCount + 1 })),
  setErrorMessage: (message) => set({ errorMessage: message }),
  setPollingStartTime: (time) => set({ pollingStartTime: time }),
  
  reset: () => set(initialState),
}));
