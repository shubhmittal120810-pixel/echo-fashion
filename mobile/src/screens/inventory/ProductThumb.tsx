import React, { useState } from 'react';
import { Image, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radii } from '../../components/ui';

/** Product image with a graceful branded placeholder when no image exists or it fails to load. */
export function ProductThumb({ uri, size = 56, radius = radii.md }: { uri: string | null | undefined; size?: number; radius?: number }) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(uri) && !failed;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: colors.paperTint,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden'
      }}
    >
      {showImage ? (
        <Image
          source={{ uri: uri as string }}
          style={{ width: size, height: size }}
          resizeMode="cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <Ionicons name="shirt-outline" size={Math.max(18, size * 0.4)} color={colors.goldDeep} />
      )}
    </View>
  );
}
