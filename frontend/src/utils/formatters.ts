/**
 * Formatter utilities for prescription data
 */

import { Medication } from '../store/prescriptionStore';

/**
 * Format date for display
 */
export function formatDate(dateString: string | null): string {
  if (!dateString) return 'Not specified';
  
  try {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return dateString;
  }
}

/**
 * Format medication for display
 */
export function formatMedication(medication: Medication): string {
  const parts = [medication.medicine_name];
  
  if (medication.dosage) parts.push(`${medication.dosage}`);
  if (medication.frequency) parts.push(`- ${medication.frequency}`);
  if (medication.duration) parts.push(`(${medication.duration})`);

  return parts.join(' ');
}

/**
 * Get medication status badge
 */
export function getMedicationBadge(medication: Medication): {
  label: string;
  color: string;
  icon: string;
} {
  if (!medication.dosage || !medication.frequency || !medication.duration) {
    return {
      label: 'Incomplete',
      color: '#ffc107',
      icon: '⚠️',
    };
  }

  if (medication.db_matched) {
    return {
      label: 'Verified',
      color: '#4caf50',
      icon: '✓',
    };
  }

  return {
    label: 'Unverified',
    color: '#ff9800',
    icon: '?',
  };
}

/**
 * Get confidence badge
 */
export function getConfidenceBadge(score: number): {
  level: string;
  color: string;
  icon: string;
} {
  if (score >= 0.85) {
    return { level: 'High', color: '#4caf50', icon: '✓' };
  }
  if (score >= 0.7) {
    return { level: 'Medium', color: '#ff9800', icon: '⚡' };
  }
  return { level: 'Low', color: '#f44336', icon: '⚠️' };
}

/**
 * Format confidence score to percentage
 */
export function formatConfidence(score: number): string {
  return `${Math.round(score * 100)}%`;
}
