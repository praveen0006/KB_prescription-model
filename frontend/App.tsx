import React, { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator, StackNavigationProp } from '@react-navigation/stack';
import { ActivityIndicator, View } from 'react-native';

import CaptureScreen from './src/screens/CaptureScreen';
import PollingScreen from './src/screens/PollingScreen';
import CorrectionScreen from './src/screens/CorrectionScreen';

import { usePrescriptionStore } from './src/store/prescriptionStore';
import prescriptionAPI from './src/services/prescriptionAPI';

const Stack = createStackNavigator();

export default function App() {
  const [initializing, setInitializing] = useState(true);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const store = usePrescriptionStore();

  useEffect(() => {
    // Initialize app
    const initializeApp = async () => {
      try {
        // TODO: Get auth token from secure storage or auth service
        const token = 'your_auth_token_here';
        setAuthToken(token);
        prescriptionAPI.setAuthToken(token);

        // Check backend health
        const isHealthy = await prescriptionAPI.checkHealth();
        if (!isHealthy) {
          console.warn('Backend is not responding');
        }
      } catch (error) {
        console.error('Initialization error:', error);
      } finally {
        setInitializing(false);
      }
    };

    initializeApp();
  }, []);

  if (initializing) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color="#0066FF" />
      </View>
    );
  }

  return (
    <NavigationContainer>
      <Stack.Navigator
        screenOptions={{
          headerShown: true,
          cardStyle: { backgroundColor: '#fff' },
        }}
      >
        <Stack.Screen
          name="Capture"
          component={CaptureScreen}
          options={{
            title: 'Digitize Prescription',
            headerLeft: () => null,
          }}
          listeners={({ navigation }: { navigation: any }) => ({
            blur: () => {
              // Cleanup on blur
            },
          })}
        />

        {store.prescriptionData?.job_id && (
          <Stack.Screen
            name="Polling"
            component={PollingScreen}
            options={{
              title: 'Processing',
              headerLeft: () => null,
            }}
            initialParams={{
              jobId: store.prescriptionData.job_id,
            }}
          />
        )}

        {store.prescriptionData?.status === 'completed' && (
          <Stack.Screen
            name="Correction"
            component={CorrectionScreen}
            options={{
              title: 'Verify Information',
              headerLeft: () => null,
            }}
            initialParams={{
              prescriptionData: store.prescriptionData,
            }}
          />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
