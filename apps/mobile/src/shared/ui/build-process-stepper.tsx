import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, View } from 'react-native';

import { Text } from '@repo/ui-mobile';

import type {
  BuildStepIndex,
  StepVisualState,
} from '@repo/shared-types/mobile/shared/ui/build-process-stepper';

export const BUILD_PROCESS_STEPS = [
  { id: 'understand', label: 'Understanding your idea' },
  { id: 'plan', label: 'Planning the app structure' },
  { id: 'design', label: 'Designing the UI' },
  { id: 'build', label: 'Building the features', subtitle: 'Writing the code' },
  { id: 'connect', label: 'Connecting everything' },
  { id: 'test', label: 'Testing & optimizing' },
] as const;

function getStepState(
  stepIndex: number,
  activeStepIndex: BuildStepIndex,
  allComplete: boolean
): StepVisualState {
  if (allComplete || stepIndex < activeStepIndex) {
    return 'completed';
  }

  if (stepIndex === activeStepIndex) {
    return 'active';
  }

  return 'pending';
}

function StepIndicator({ state }: { state: StepVisualState }) {
  if (state === 'completed') {
    return (
      <View className="size-7 items-center justify-center rounded-full bg-[#ff4b0a]">
        <SymbolView
          name={{
            ios: 'checkmark',
            android: 'check',
            web: 'check',
          }}
          size={14}
          tintColor="#ffffff"
        />
      </View>
    );
  }

  if (state === 'active') {
    return (
      <View className="size-7 items-center justify-center rounded-full border-2 border-[#ff4b0a] bg-[#fff0e8]">
        <ActivityIndicator color="#ff4b0a" size="small" />
      </View>
    );
  }

  return <View className="size-7 rounded-full border-2 border-[#d9d9d9] bg-white" />;
}

function StepRow({
  isLast,
  label,
  state,
  subtitle,
}: {
  isLast: boolean;
  label: string;
  state: StepVisualState;
  subtitle?: string;
}) {
  const isActive = state === 'active';

  return (
    <View className="flex-row gap-3">
      <View className="items-center">
        <StepIndicator state={state} />
        {!isLast ? <View className="my-1 min-h-[28px] w-[2px] flex-1 bg-[#e8e8e8]" /> : null}
      </View>

      <View className={`mb-5 flex-1 ${isActive ? '-mt-1' : ''}`}>
        {isActive ? (
          <View className="rounded-[14px] border border-[#ff4b0a]/30 bg-[#fff5f0] px-4 py-3">
            <Text className="text-[15px] font-semibold text-[#15130f]">{label}</Text>
            {subtitle ? (
              <Text className="mt-0.5 text-[13px] text-[#6b625c]">{subtitle}</Text>
            ) : null}
          </View>
        ) : (
          <View className="pt-1">
            <Text
              className={`text-[15px] font-medium ${
                state === 'completed' ? 'text-[#15130f]' : 'text-[#a8a8a8]'
              }`}
            >
              {label}
            </Text>
            {subtitle && state !== 'pending' ? (
              <Text className="mt-0.5 text-[13px] text-[#6b625c]">{subtitle}</Text>
            ) : null}
          </View>
        )}
      </View>
    </View>
  );
}

export function BuildProcessStepper({
  activeStepIndex,
  allComplete = false,
}: {
  activeStepIndex: BuildStepIndex;
  allComplete?: boolean;
}) {
  return (
    <View>
      {BUILD_PROCESS_STEPS.map((step, index) => (
        <StepRow
          isLast={index === BUILD_PROCESS_STEPS.length - 1}
          key={step.id}
          label={step.label}
          state={getStepState(index, activeStepIndex, allComplete)}
          subtitle={'subtitle' in step ? step.subtitle : undefined}
        />
      ))}
    </View>
  );
}

export function BuildTipBanner() {
  return (
    <View className="flex-row items-start gap-3 rounded-[16px] bg-[#fff5f0] px-4 py-3.5">
      <View className="size-8 items-center justify-center rounded-full bg-[#fff0e8]">
        <SymbolView
          name={{
            ios: 'lightbulb.fill',
            android: 'lightbulb',
            web: 'lightbulb',
          }}
          size={16}
          tintColor="#ff4b0a"
        />
      </View>
      <Text className="flex-1 text-[14px] leading-5 text-[#6b625c]">
        This might take a few minutes. You&apos;ll get a notification when it&apos;s ready!
      </Text>
    </View>
  );
}
