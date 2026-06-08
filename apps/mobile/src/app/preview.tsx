import type {
  CodeGeneration,
  CodeGenerationSandboxControl,
} from '@repo/api-client';
import { BrandBackground, Screen, Text } from '@repo/ui-mobile';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import type { ComponentProps, ComponentType } from 'react';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { mobileApiClient } from '@/shared/api/mobile-api';
import { MobileLogo } from '@/shared/brand/mobile-logo';
import { getParam } from '@/shared/navigation/params';
import { routes } from '@/shared/navigation/routes';

const DEFAULT_SANDBOX_HEARTBEAT_INTERVAL_MS = 60_000;
const WebView = loadWebView();

type SymbolName = ComponentProps<typeof SymbolView>['name'];
type WebViewHandle = {
  reload: () => void;
};

function loadWebView() {
  try {
    // This guarded require keeps the route loadable until the iOS dev client is rebuilt.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-webview').WebView as ComponentType<any>;
  } catch {
    return null;
  }
}

export default function PreviewScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const codeGenerationId = getParam(params.id);
  const webViewRef = useRef<WebViewHandle>(null);
  const [codeGeneration, setCodeGeneration] = useState<CodeGeneration | null>(
    null
  );
  const [sandboxControl, setSandboxControl] =
    useState<CodeGenerationSandboxControl | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isWebViewLoading, setIsWebViewLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    async function loadPreview() {
      if (!codeGenerationId) {
        setErrorMessage('Missing preview id.');
        setIsLoading(false);
        return;
      }

      try {
        const response =
          await mobileApiClient.getCodeGenerationById(codeGenerationId);
        const nextCodeGeneration = response.data.codeGeneration;

        if (!mounted) {
          return;
        }

        setCodeGeneration(nextCodeGeneration);
        setSandboxControl(response.data.sandboxControl ?? null);
        setPreviewUrl(nextCodeGeneration?.sandboxPreviewUrl ?? null);
        setErrorMessage(
          nextCodeGeneration?.sandboxErrorMessage ??
            nextCodeGeneration?.errorMessage ??
            null
        );
      } catch (error) {
        if (mounted) {
          setErrorMessage(
            error instanceof Error ? error.message : 'Unable to load preview.'
          );
        }
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    }

    void loadPreview();

    return () => {
      mounted = false;
    };
  }, [codeGenerationId]);

  useEffect(() => {
    if (!codeGeneration?.id || !sandboxControl?.url) {
      return;
    }

    const control = sandboxControl;
    const heartbeatUrl = new URL('/sandbox/heartbeat', control.url);
    heartbeatUrl.searchParams.set('codeGenerationId', codeGeneration.id);
    const stopUrl = new URL('/sandbox/stop', control.url);
    stopUrl.searchParams.set('codeGenerationId', codeGeneration.id);
    const heartbeatIntervalMs =
      control.heartbeatIntervalMs || DEFAULT_SANDBOX_HEARTBEAT_INTERVAL_MS;

    async function sendHeartbeat() {
      await fetch(heartbeatUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${control.token}`,
        },
      }).catch(() => null);
    }

    async function stopSandbox() {
      await fetch(stopUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${control.token}`,
        },
      }).catch(() => null);
    }

    void sendHeartbeat();
    const interval = setInterval(
      () => void sendHeartbeat(),
      heartbeatIntervalMs
    );

    return () => {
      clearInterval(interval);
      void stopSandbox();
    };
  }, [codeGeneration?.id, sandboxControl]);

  return (
    <BrandBackground intensity="soft">
      <Screen className="bg-transparent" contentClassName="px-0">
        <View className="h-16 flex-row items-center justify-between px-4">
          <Pressable
            accessibilityLabel="Back to home"
            accessibilityRole="button"
            className="size-11 items-center justify-center rounded-[16px] border border-white/80 bg-white/80"
            onPress={() => router.replace(routes.home)}
          >
            <SymbolView
              name={{
                ios: 'chevron.left',
                android: 'chevron_left',
                web: 'chevron_left',
              }}
              size={20}
              tintColor="#15130f"
            />
          </Pressable>
          <View className="min-w-0 flex-1 flex-row items-center justify-center gap-2 px-3">
            <MobileLogo size={24} />
            <Text
              className="text-[20px] font-bold text-[#15130f]"
              numberOfLines={1}
            >
              Preview
            </Text>
          </View>
          <View className="flex-row items-center gap-2">
            <ToolbarButton
              accessibilityLabel="Reload preview"
              icon={{
                ios: 'arrow.clockwise',
                android: 'refresh',
                web: 'refresh',
              }}
              onPress={() => webViewRef.current?.reload()}
            />
          </View>
        </View>

        <View className="flex-1 overflow-hidden border-t border-[#ead7ca] bg-white">
          {isLoading ? (
            <CenteredState label="Loading preview" />
          ) : previewUrl && WebView ? (
            <>
              <WebView
                ref={webViewRef}
                source={{ uri: previewUrl }}
                style={styles.webview}
                onError={() => setErrorMessage('Preview failed to load.')}
                onLoadEnd={() => setIsWebViewLoading(false)}
                onLoadStart={() => setIsWebViewLoading(true)}
              />
              {isWebViewLoading ? (
                <View className="absolute top-0 right-0 left-0 h-1 bg-[#fff0e8]">
                  <View className="h-1 w-2/3 rounded-r-full bg-[#ff4b0a]" />
                </View>
              ) : null}
            </>
          ) : previewUrl ? (
            <NativeModuleMissingState />
          ) : (
            <CenteredState
              label={errorMessage ?? 'Preview is not ready yet.'}
            />
          )}
        </View>

        {errorMessage && previewUrl ? (
          <View className="absolute right-4 bottom-6 left-4 rounded-[18px] border border-red-200 bg-red-50 px-4 py-3 shadow-sm">
            <Text className="text-sm font-semibold text-red-700">
              {errorMessage}
            </Text>
          </View>
        ) : null}
      </Screen>
    </BrandBackground>
  );
}

function NativeModuleMissingState() {
  return (
    <View className="flex-1 items-center justify-center gap-4 px-8">
      <View className="size-14 items-center justify-center rounded-[20px] bg-[#15130f]">
        <SymbolView
          name={{
            ios: 'square.stack.3d.up.slash',
            android: 'web_asset_off',
            web: 'web_asset_off',
          }}
          size={24}
          tintColor="#ffffff"
        />
      </View>
      <View className="gap-2">
        <Text className="text-center text-[20px] font-bold text-[#15130f]">
          Rebuild the iOS app
        </Text>
        <Text className="text-center text-[16px] leading-6 text-[#6b625c]">
          The preview is ready, but this iOS dev client was built before the
          native WebView module was added. Rebuild the iOS app to render
          previews inside Unlovable.
        </Text>
        <Text className="text-center text-[14px] leading-5 font-semibold text-[#15130f]">
          bun --cwd apps/mobile run dev:install-ios
        </Text>
      </View>
    </View>
  );
}

function ToolbarButton({
  accessibilityLabel,
  icon,
  onPress,
}: {
  accessibilityLabel: string;
  icon: { ios: string; android: string; web: string };
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      className="size-11 items-center justify-center rounded-[16px] border border-white/80 bg-white/80"
      onPress={onPress}
    >
      <SymbolView name={icon as SymbolName} size={19} tintColor="#15130f" />
    </Pressable>
  );
}

function CenteredState({ label }: { label: string }) {
  return (
    <View className="flex-1 items-center justify-center gap-3 px-8">
      <ActivityIndicator color="#ff4b0a" />
      <Text className="text-center text-[16px] leading-6 font-medium text-[#6b625c]">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  webview: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
});
