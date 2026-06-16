import React, { useState } from 'react';
import {
  View,
  StyleSheet,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
} from 'react-native';
import { PrescriptionData } from '../store/prescriptionStore';
import prescriptionAPI from '../services/prescriptionAPI';

interface CorrectionScreenProps {
  prescriptionData: PrescriptionData;
  onConfirm?: (corrections: any[]) => void;
  onCancel?: () => void;
}

export const CorrectionScreen: React.FC<CorrectionScreenProps> = ({
  prescriptionData,
  onConfirm,
  onCancel,
}) => {
  const [corrections, setCorrections] = useState<any[]>([]);
  const [editedData, setEditedData] = useState({ ...prescriptionData });
  const [loading, setLoading] = useState(false);

  const handleFieldChange = (field: string, value: string) => {
    setEditedData((prev) => ({
      ...prev,
      [field]: value,
    }));

    // Track correction
    if (value !== prescriptionData[field as keyof PrescriptionData]) {
      const existing = corrections.find((c) => c.field_name === field);
      if (existing) {
        existing.corrected_value = value;
      } else {
        corrections.push({
          field_name: field,
          original_value: prescriptionData[field as keyof PrescriptionData],
          corrected_value: value,
        });
      }
    }
  };

  const handleMedicationChange = (index: number, field: string, value: string) => {
    const updatedMeds = [...editedData.medications];
    (updatedMeds[index] as any)[field] = value;
    setEditedData((prev) => ({
      ...prev,
      medications: updatedMeds,
    }));

    // Track correction
    const fieldName = `medications[${index}].${field}`;
    const existing = corrections.find((c) => c.field_name === fieldName);
    if (existing) {
      existing.corrected_value = value;
    } else {
      corrections.push({
        field_name: fieldName,
        original_value: prescriptionData.medications[index][field as keyof any],
        corrected_value: value,
      });
    }
  };

  const handleConfirm = async () => {
    try {
      setLoading(true);

      // Save corrections if any
      if (corrections.length > 0) {
        await prescriptionAPI.saveCorrections(
          prescriptionData.job_id,
          corrections
        );
      }

      Alert.alert('Success', 'Prescription saved successfully!');
      onConfirm?.(corrections);
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to save corrections');
    } finally {
      setLoading(false);
    }
  };

  const renderConfidenceBadge = () => {
    if (prescriptionData.confidence_score < 0.5) {
      return (
        <View style={[styles.badge, styles.lowConfidence]}>
          <Text style={styles.badgeText}>
            ⚠️ Low Confidence ({(prescriptionData.confidence_score * 100).toFixed(0)}%)
          </Text>
        </View>
      );
    }
    return null;
  };

  return (
    <ScrollView style={styles.container}>
      {prescriptionData.review_required && (
        <View style={styles.warningBanner}>
          <Text style={styles.warningText}>
            ⚠️ Please review and verify the extracted information
          </Text>
        </View>
      )}

      {renderConfidenceBadge()}

      {/* Header Fields */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Patient Information</Text>

        <Text style={styles.fieldLabel}>Patient Name</Text>
        <TextInput
          style={styles.input}
          value={editedData.patient_name || ''}
          onChangeText={(value) => handleFieldChange('patient_name', value)}
          placeholder="Enter patient name"
        />

        <Text style={styles.fieldLabel}>Doctor Name</Text>
        <TextInput
          style={styles.input}
          value={editedData.doctor_name || ''}
          onChangeText={(value) => handleFieldChange('doctor_name', value)}
          placeholder="Enter doctor name"
        />

        <Text style={styles.fieldLabel}>Hospital/Clinic</Text>
        <TextInput
          style={styles.input}
          value={editedData.hospital_name || ''}
          onChangeText={(value) => handleFieldChange('hospital_name', value)}
          placeholder="Enter hospital name"
        />

        <Text style={styles.fieldLabel}>Date</Text>
        <TextInput
          style={styles.input}
          value={editedData.date || ''}
          onChangeText={(value) => handleFieldChange('date', value)}
          placeholder="YYYY-MM-DD"
        />
      </View>

      {/* Medications */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Medications</Text>

        {editedData.medications.map((med, index) => (
          <View key={index} style={styles.medicationCard}>
            {!med.db_matched && (
              <View style={styles.unverifiedBadge}>
                <Text style={styles.unverifiedText}>🔔 Unverified Medicine</Text>
              </View>
            )}

            <Text style={styles.medLabel}>Medicine Name</Text>
            <TextInput
              style={styles.input}
              value={med.medicine_name}
              onChangeText={(value) =>
                handleMedicationChange(index, 'medicine_name', value)
              }
            />

            <Text style={styles.medLabel}>Dosage</Text>
            <TextInput
              style={[
                styles.input,
                !med.dosage && styles.missingFieldBorder,
              ]}
              value={med.dosage || ''}
              onChangeText={(value) =>
                handleMedicationChange(index, 'dosage', value)
              }
              placeholder="e.g., 1 tablet"
            />

            <Text style={styles.medLabel}>Frequency</Text>
            <TextInput
              style={[
                styles.input,
                !med.frequency && styles.missingFieldBorder,
              ]}
              value={med.frequency || ''}
              onChangeText={(value) =>
                handleMedicationChange(index, 'frequency', value)
              }
              placeholder="e.g., Three times daily"
            />

            <Text style={styles.medLabel}>Duration</Text>
            <TextInput
              style={[
                styles.input,
                !med.duration && styles.missingFieldBorder,
              ]}
              value={med.duration || ''}
              onChangeText={(value) =>
                handleMedicationChange(index, 'duration', value)
              }
              placeholder="e.g., 5 days"
            />
          </View>
        ))}
      </View>

      {/* Notes */}
      <View style={styles.section}>
        <Text style={styles.fieldLabel}>Additional Notes</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          value={editedData.notes || ''}
          onChangeText={(value) => handleFieldChange('notes', value)}
          placeholder="Any additional instructions"
          multiline
          numberOfLines={4}
        />
      </View>

      {/* Action Buttons */}
      <View style={styles.buttonContainer}>
        <TouchableOpacity
          style={[styles.button, styles.cancelButton]}
          onPress={onCancel}
          disabled={loading}
        >
          <Text style={styles.buttonText}>Cancel</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.button, styles.confirmButton]}
          onPress={handleConfirm}
          disabled={loading}
        >
          <Text style={styles.buttonText}>
            {loading ? 'Saving...' : 'Confirm & Save'}
          </Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  warningBanner: {
    backgroundColor: '#fff3cd',
    borderLeftWidth: 4,
    borderLeftColor: '#ff9800',
    padding: 12,
    marginBottom: 16,
    borderRadius: 4,
  },
  warningText: {
    color: '#856404',
    fontSize: 14,
    fontWeight: '600',
  },
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    marginBottom: 16,
  },
  lowConfidence: {
    backgroundColor: '#ffebee',
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#d32f2f',
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#000',
    marginBottom: 12,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#666',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 12,
    color: '#000',
  },
  textArea: {
    textAlignVertical: 'top',
  },
  missingFieldBorder: {
    borderColor: '#ffc107',
    backgroundColor: '#fffde7',
  },
  medicationCard: {
    backgroundColor: '#f9f9f9',
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#eee',
  },
  unverifiedBadge: {
    backgroundColor: '#fff3cd',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    marginBottom: 12,
  },
  unverifiedText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#856404',
  },
  medLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#666',
    marginBottom: 6,
  },
  buttonContainer: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 32,
  },
  button: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButton: {
    backgroundColor: '#f0f0f0',
  },
  confirmButton: {
    backgroundColor: '#0066FF',
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#000',
  },
});

export default CorrectionScreen;
