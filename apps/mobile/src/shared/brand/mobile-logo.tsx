import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

export function MobileLogo({ size = 28 }: { size?: number }) {
  return (
    <View style={[styles.container, { height: size, width: size }]}>
      <Image
        contentFit="contain"
        source={require('@/assets/images/unlovable-mark.png') as number}
        style={styles.image}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    height: '100%',
    width: '100%',
  },
});
