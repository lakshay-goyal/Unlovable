import * as SecureStore from 'expo-secure-store';

const onboardingKey = 'unlovable.onboarding-complete';

export async function readOnboardingComplete() {
  try {
    return (await SecureStore.getItemAsync(onboardingKey)) === 'true';
  } catch {
    return false;
  }
}

export async function writeOnboardingComplete() {
  try {
    await SecureStore.setItemAsync(onboardingKey, 'true');
  } catch {
    // On web or unavailable secure storage, keep the navigation flow moving.
  }
}
