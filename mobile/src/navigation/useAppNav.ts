import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { AppStackParamList } from './types';

/** Typed navigation into the authenticated stack (works from tab screens too). */
export function useAppNav() {
  return useNavigation<NativeStackNavigationProp<AppStackParamList>>();
}
