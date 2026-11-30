import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { RegistrationApp } from './src/auth/registration-app';

export default function App() {
  return <SafeAreaProvider initialMetrics={initialWindowMetrics}>
    <StatusBar style="dark" />
    <RegistrationApp />
  </SafeAreaProvider>;
}
