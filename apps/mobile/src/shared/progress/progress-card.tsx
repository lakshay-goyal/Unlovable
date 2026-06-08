import { Text } from '@repo/ui-mobile';
import { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';
import { ActivityIndicator, View } from 'react-native';

export type StageState = 'running' | 'done' | 'error';

export type StageCard = {
  id: string;
  title: string;
  description: string;
  state: StageState;
  icon: {
    ios: string;
    android: string;
    web: string;
  };
};

type SymbolName = ComponentProps<typeof SymbolView>['name'];

export function ProgressCard({ card }: { card: StageCard }) {
  const tint =
    card.state === 'done'
      ? '#168a4a'
      : card.state === 'error'
        ? '#c62828'
        : '#ff4b0a';
  const background =
    card.state === 'done'
      ? 'bg-[#ecfff4]'
      : card.state === 'error'
        ? 'bg-red-50'
        : 'bg-white/90';

  return (
    <View
      className={`flex-row gap-3 rounded-[22px] border border-[#ead7ca] p-4 shadow-sm ${background}`}
    >
      <View className="size-11 items-center justify-center rounded-[16px] bg-[#15130f]">
        <SymbolView
          name={card.icon as SymbolName}
          size={20}
          tintColor="#ffffff"
        />
      </View>
      <View className="flex-1 gap-1">
        <View className="flex-row items-center justify-between gap-3">
          <Text className="flex-1 text-[17px] font-bold text-[#15130f]">
            {card.title}
          </Text>
          {card.state === 'running' ? (
            <ActivityIndicator color={tint} size="small" />
          ) : (
            <SymbolView
              name={{
                ios:
                  card.state === 'done'
                    ? 'checkmark.circle.fill'
                    : 'xmark.octagon.fill',
                android: card.state === 'done' ? 'check_circle' : 'error',
                web: card.state === 'done' ? 'check_circle' : 'error',
              }}
              size={18}
              tintColor={tint}
            />
          )}
        </View>
        <Text className="text-[15px] leading-5 text-[#6b625c]">
          {card.description}
        </Text>
      </View>
    </View>
  );
}

export function StatusPill({ state }: { state: StageState }) {
  const label =
    state === 'done'
      ? 'Ready'
      : state === 'error'
        ? 'Needs attention'
        : 'Running';
  const className =
    state === 'done'
      ? 'bg-[#ecfff4]'
      : state === 'error'
        ? 'bg-red-50'
        : 'bg-[#fff0e8]';
  const textClassName =
    state === 'done'
      ? 'text-[#168a4a]'
      : state === 'error'
        ? 'text-red-700'
        : 'text-[#ff4b0a]';

  return (
    <View className={`rounded-full px-3 py-1 ${className}`}>
      <Text
        family="accent"
        className={`text-[10px] font-semibold uppercase ${textClassName}`}
      >
        {label}
      </Text>
    </View>
  );
}
