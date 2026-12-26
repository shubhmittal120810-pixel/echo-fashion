/**
 * ÉCHO design language — ink, ivory and muted gold with editorial serif type.
 */
export const colors = {
  ink: '#0B0B0C',
  inkSoft: '#151517',
  inkElevated: '#1E1E22',
  inkLine: 'rgba(244, 239, 230, 0.14)',
  ivory: '#F4EFE6',
  paper: '#FFFDF9',
  paperTint: '#EFE8DC',
  gold: '#B79C72',
  goldLight: '#D9C39A',
  goldDeep: '#8B6F45',
  text: '#151412',
  textSoft: '#3D3830',
  muted: '#756C5F',
  mutedLight: '#A69E90',
  onDark: '#F4EFE6',
  onDarkMuted: '#A79F92',
  line: 'rgba(11, 11, 12, 0.10)',
  lineStrong: 'rgba(11, 11, 12, 0.18)',
  white: '#FFFFFF',
  success: '#2E7D5B',
  successBg: '#E3F2EA',
  warning: '#A66A14',
  warningBg: '#FBEFD9',
  danger: '#B23A3A',
  dangerBg: '#F9E3E1',
  info: '#365F8C',
  infoBg: '#E4EDF7',
  purple: '#6A4C93',
  purpleBg: '#EFE8F7',
  overlay: 'rgba(6, 6, 7, 0.58)'
} as const;

export const fonts = {
  serif: 'BodoniModa_600SemiBold',
  serifBold: 'BodoniModa_700Bold',
  serifItalic: 'BodoniModa_500Medium_Italic',
  sans: 'Manrope_400Regular',
  sansMedium: 'Manrope_500Medium',
  sansSemi: 'Manrope_600SemiBold',
  sansBold: 'Manrope_700Bold',
  sansExtra: 'Manrope_800ExtraBold'
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
  xxxl: 36
} as const;

export const radii = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999
} as const;

export const shadow = {
  card: {
    shadowColor: '#0B0B0C',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 2
  },
  floating: {
    shadowColor: '#0B0B0C',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.22,
    shadowRadius: 20,
    elevation: 8
  }
} as const;
