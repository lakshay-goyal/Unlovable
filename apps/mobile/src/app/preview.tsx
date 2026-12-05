import { useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, View } from 'react-native';

import { Screen, Text } from '@repo/ui-mobile';
import { CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS as DEFAULT_SANDBOX_HEARTBEAT_INTERVAL_MS } from '@repo/utils/constants/network/timeouts';

import type { CodeGeneration, CodeGenerationSandboxControl } from '@repo/backend-api-client';
import type * as WebViewModule from 'react-native-webview';

import { mobileApiClient } from '@/shared/api/mobile-api';
import { getParam } from '@/shared/navigation/params';
import { routes } from '@/shared/navigation/routes';
import { PreviewHeader } from '@/shared/ui/app-header';

const WebView = loadWebView();

function loadWebView() {
  try {
    // This guarded require keeps the route loadable until the iOS dev client is rebuilt.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const module = require('react-native-webview') as typeof WebViewModule;
    return module.WebView;
  } catch {
    return null;
  }
}

export default function PreviewScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const codeGenerationId = getParam(params.id);
  const webViewRef = useRef<WebViewModule.WebView>(null);
  const [codeGeneration, setCodeGeneration] = useState<CodeGeneration | null>(null);
  const [sandboxControl, setSandboxControl] = useState<CodeGenerationSandboxControl | null>(null);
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
        const response = await mobileApiClient.getCodeGenerationById(codeGenerationId);
        const nextCodeGeneration = response.data.codeGeneration;

        if (!mounted) {
          return;
        }

        setCodeGeneration(nextCodeGeneration);
        setSandboxControl(response.data.sandboxControl ?? null);
        setPreviewUrl(nextCodeGeneration?.sandboxPreviewUrl ?? null);
        setErrorMessage(
          nextCodeGeneration?.sandboxErrorMessage ?? nextCodeGeneration?.errorMessage ?? null
        );
      } catch (error) {
        if (mounted) {
          setErrorMessage(error instanceof Error ? error.message : 'Unable to load preview.');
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
    const interval = setInterval(() => void sendHeartbeat(), heartbeatIntervalMs);

    return () => {
      clearInterval(interval);
      void stopSandbox();
    };
  }, [codeGeneration?.id, sandboxControl]);

  function handleShare() {
    if (previewUrl) {
      void Linking.openURL(previewUrl);
    }
  }

  return (
    <Screen className="bg-white" contentClassName="px-0">
      <View className="px-4">
        <PreviewHeader
          onClose={() => router.replace(routes.home)}
          onShare={previewUrl ? handleShare : undefined}
        />
      </View>

      <View className="flex-1 overflow-hidden bg-white">
        {isLoading ? (
          <CenteredState label="Loading preview" />
        ) : previewUrl && WebView ? (
          <>
            <WebView
              ref={webViewRef}
              source={{ uri: previewUrl }}
              // The preview runs generated code: never let it navigate to app schemes
              // (tel:, intent:, custom deep links) or local files, only to web pages.
              originWhitelist={WEB_ORIGINS}
              onShouldStartLoadWithRequest={(request) => isWebPageUrl(request.url)}
              style={styles.webview}
              onError={() => setErrorMessage('Preview failed to load.')}
              onLoadEnd={() => setIsWebViewLoading(false)}
              onLoadStart={() => setIsWebViewLoading(true)}
            />
            {isWebViewLoading ? (
              <View className="absolute top-0 right-0 left-0 h-0.5 bg-[#fff0e8]">
                <View className="h-0.5 w-2/3 bg-[#ff4b0a]" />
              </View>
            ) : null}
          </>
        ) : previewUrl ? (
          <NativeModuleMissingState />
        ) : (
          <CenteredState label={errorMessage ?? 'Preview is not ready yet.'} />
        )}
      </View>

      {errorMessage && previewUrl ? (
        <View className="absolute right-4 bottom-6 left-4 rounded-[16px] border border-red-200 bg-red-50 px-4 py-3 shadow-sm">
          <Text className="text-sm font-semibold text-red-700">{errorMessage}</Text>
        </View>
      ) : null}
    </Screen>
  );
}

const WEB_ORIGINS = ['https://*', 'http://*'];

function isWebPageUrl(url: string): boolean {
  return url.startsWith('https://') || url.startsWith('http://') || url === 'about:blank';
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
          The preview is ready, but this iOS dev client was built before the native WebView module
          was added. Rebuild the iOS app to render previews inside Unlovable.
        </Text>
        <Text className="text-center text-[14px] leading-5 font-semibold text-[#15130f]">
          bun --cwd apps/mobile run dev:install-ios
        </Text>
      </View>
    </View>
  );
}

function CenteredState({ label }: { label: string }) {
  return (
    <View className="flex-1 items-center justify-center gap-3 px-8">
      <ActivityIndicator color="#ff4b0a" />
      <Text className="text-center text-[16px] leading-6 font-medium text-[#6b625c]">{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  webview: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
});
