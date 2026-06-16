import React from 'react';
import { View, StyleSheet, Text } from 'react-native';
import { Medication } from '../store/prescriptionStore';

interface MedicationCardProps {
  medication: Medication;
  index: number;
  onEdit?: (index: number) => void;
}

export const MedicationCard: React.FC<MedicationCardProps> = ({
  medication,
  index,
  onEdit,
}) => {
  return (
    <View style={styles.card}>
      {!medication.db_matched && (
        <View style={styles.unverifiedBadge}>
          <Text style={styles.badgeText}>🔔 Unverified</Text>
        </View>
      )}

      {medication.db_matched && (
        <View style={styles.verifiedBadge}>
          <Text style={styles.badgeText}>✓ Verified</Text>
        </View>
      )}

      <Text style={styles.medicineName}>{medication.medicine_name}</Text>

      <View style={styles.detailsRow}>
        <Text style={styles.detailLabel}>Dosage:</Text>
        <Text style={[styles.detail, !medication.dosage && styles.missing]}>
          {medication.dosage || '(Missing)'}
        </Text>
      </View>

      <View style={styles.detailsRow}>
        <Text style={styles.detailLabel}>Frequency:</Text>
        <Text style={[styles.detail, !medication.frequency && styles.missing]}>
          {medication.frequency || '(Missing)'}
        </Text>
      </View>

      <View style={styles.detailsRow}>
        <Text style={styles.detailLabel}>Duration:</Text>
        <Text style={[styles.detail, !medication.duration && styles.missing]}>
          {medication.duration || '(Missing)'}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#f9f9f9',
    padding: 12,
    marginVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#eee',
  },
  unverifiedBadge: {
    backgroundColor: '#fff3cd',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  verifiedBadge: {
    backgroundColor: '#d4edda',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#333',
  },
  medicineName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#000',
    marginBottom: 8,
  },
  detailsRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  detailLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#666',
    width: 70,
  },
  detail: {
    fontSize: 12,
    color: '#333',
    flex: 1,
  },
  missing: {
    color: '#d32f2f',
    fontStyle: 'italic',
  },
});

export default MedicationCard;
