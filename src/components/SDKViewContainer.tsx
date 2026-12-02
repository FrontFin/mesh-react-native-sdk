import React from 'react';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { getThemeColor } from '../utils/theme';

type Props = {
  children: ReactNode
  isDarkTheme?: boolean
};

export const SDKViewContainer = ({ children, isDarkTheme }: Props) => {
  return (
    <View style={{ flex: 1, backgroundColor: getThemeColor(isDarkTheme ?? false) }} testID={'link-connect-view-component'}>
      {children}
    </View>
  );
};
