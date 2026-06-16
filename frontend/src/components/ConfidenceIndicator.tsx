import React from 'react';
import { View, StyleSheet, Text, TouchableOpacity } from 'react-native';

interface ConfidenceIndicatorProps {
  score: number;
  showMessage?: boolean;
}

export const ConfidenceIndicator: React.FC<ConfidenceIndicatorProps> = ({
  score,
  showMessage = true,
}) => {
  const getConfidenceColor = (score: number) => {
    if (score >= 0.85) return '#4caf50'; // Green
    if (score >= 0.7) return '#ff9800'; // Orange
    return '#f44336'; // Red
  };

  const getConfidenceLabel = (score: number) => {
    if (score >= 0.85) return 'High';
    if (score >= 0.7) return 'Medium';
    return 'Low';
  };

  const percentage = Math.round(score * 100);
  const color = getConfidenceColor(score);
  const label = getConfidenceLabel(score);

  return (
    <View style={styles.container}>
      <View style={styles.bar}>
        <View
          style={[
            styles.fill,
            {
              width: `${percentage}%`,
              backgroundColor: color,
            },
          ]}
        />
      </View>

      <View style={styles.label}>
        <Text style={styles.labelText}>{label} Confidence</Text>
        <Text style={styles.percentageText}>{percentage}%</Text>
      </View>

      {showMessage && score < 0.75 && (
        <Text style={styles.warningMessage}>
          📸 Consider retaking the photo for better accuracy
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
    marginVertical: 12,
  },
  bar: {
    height: 8,
    backgroundColor: '#e0e0e0',
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 8,
  },
  fill: {
    height: '100%',
    borderRadius: 4,
  },
  label: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  labelText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#666',
  },
  percentageText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#000',
  },
  warningMessage: {
    fontSize: 12,
    color: '#f57c00',
    marginTop: 8,
    fontWeight: '500',
  },
});

export default ConfidenceIndicator;
