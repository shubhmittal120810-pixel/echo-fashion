import React, { useState } from 'react';
import { Alert, Image, Linking, RefreshControl, ScrollView, Share, View } from 'react-native';
import {
  AppText,
  Body,
  Button,
  Card,
  ErrorBanner,
  InfoRow,
  LoadingView,
  Notice,
  PageHeader,
  SectionTitle,
  colors,
  fonts,
  radii,
  spacing
} from '../components/ui';
import { useAppNav } from '../navigation/useAppNav';
import { useResource } from '../hooks/useResource';
import { appApi, errorMessage } from '../api/api';

export function DownloadAppScreen() {
  const nav = useAppNav();
  const res = useResource(() => appApi.release(), []);
  const [opening, setOpening] = useState<'apk' | 'page' | 'share' | null>(null);
  const release = res.data?.release || null;

  const openUrl = async (kind: 'apk' | 'page', url: string) => {
    if (opening) return;
    setOpening(kind);
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Unable to open link', 'Please copy the link and open it in your browser.');
    } finally {
      setOpening(null);
    }
  };

  const shareLink = async () => {
    if (!release || opening) return;
    setOpening('share');
    try {
      await Share.share({
        title: `${release.appName} ${release.version}`,
        message: `Install the ${release.appName} app (Android) — version ${release.version}:\n${release.downloadUrl}`
      });
    } catch (err) {
      Alert.alert('Share', errorMessage(err));
    } finally {
      setOpening(null);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.ink }}>
      <PageHeader
        eyebrow="Android app"
        title="Download & share"
        subtitle="Install ÉCHO Employee on an Android phone."
        onBack={() => nav.goBack()}
      />
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.ivory }}
        contentContainerStyle={{ paddingBottom: 36 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={res.refreshing}
            onRefresh={res.refresh}
            tintColor={colors.goldDeep}
            colors={[colors.goldDeep]}
            progressBackgroundColor={colors.paper}
          />
        }
      >
        <Body>
          {res.loading && !release ? (
            <Card>
              <LoadingView label="Loading release details…" />
            </Card>
          ) : res.error && !release ? (
            <ErrorBanner message={res.error} onRetry={res.reload} />
          ) : release ? (
            <>
              {res.error ? (
                <View style={{ marginBottom: spacing.md }}>
                  <ErrorBanner message={res.error} onRetry={res.reload} />
                </View>
              ) : null}

              {/* Release card */}
              <View
                style={{
                  backgroundColor: colors.ink,
                  borderRadius: radii.xl,
                  padding: 22,
                  alignItems: 'center',
                  marginBottom: spacing.lg,
                  overflow: 'hidden'
                }}
              >
                <Image source={require('../../assets/logo.png')} style={{ width: 64, height: 64, marginBottom: 10 }} resizeMode="contain" />
                <AppText style={{ fontFamily: fonts.serif, fontSize: 28, letterSpacing: 6, color: colors.onDark }}>ÉCHO</AppText>
                <AppText variant="caption" color={colors.gold} style={{ marginTop: 4 }}>
                  Employee · {release.platform}
                </AppText>
                <AppText variant="small" color={colors.onDarkMuted} align="center" style={{ marginTop: 10 }}>
                  Version {release.version}
                  {release.sizeLabel ? ` · ${release.sizeLabel}` : ''}
                </AppText>
                <Button
                  label={`Download for Android (${release.version})`}
                  onPress={() => void openUrl('apk', release.downloadUrl)}
                  variant="gold"
                  size="lg"
                  icon="download-outline"
                  loading={opening === 'apk'}
                  style={{ marginTop: 18 }}
                />
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                  <Button
                    label="Open download page"
                    onPress={() => void openUrl('page', release.pageUrl)}
                    variant="ghostLight"
                    size="sm"
                    icon="globe-outline"
                    fullWidth={false}
                    loading={opening === 'page'}
                    style={{ flex: 1 }}
                  />
                  <Button
                    label="Share link"
                    onPress={() => void shareLink()}
                    variant="ghostLight"
                    size="sm"
                    icon="share-social-outline"
                    fullWidth={false}
                    loading={opening === 'share'}
                    style={{ flex: 1 }}
                  />
                </View>
              </View>

              {/* QR code */}
              <SectionTitle eyebrow="Scan with the phone camera" title="QR code" />
              <Card style={{ alignItems: 'center', marginBottom: spacing.lg }}>
                <View
                  style={{
                    padding: 10,
                    borderRadius: radii.md,
                    backgroundColor: colors.white,
                    borderWidth: 1,
                    borderColor: colors.line
                  }}
                >
                  <Image
                    source={{ uri: release.qrUrl }}
                    style={{ width: 216, height: 216 }}
                    resizeMode="contain"
                    accessibilityLabel="QR code that opens the ÉCHO Employee APK download"
                  />
                </View>
                <AppText variant="small" color={colors.muted} align="center" style={{ marginTop: 12 }}>
                  Point an Android camera at the code to download the APK directly. It always resolves to the latest release.
                </AppText>
                <AppText variant="tiny" color={colors.mutedLight} align="center" style={{ marginTop: 6 }} selectable>
                  {release.downloadUrl}
                </AppText>
              </Card>

              {/* Release details */}
              <SectionTitle eyebrow="Build details" title="Release information" />
              <Card style={{ marginBottom: spacing.lg }}>
                <InfoRow icon="pricetag-outline" label="App" value={release.appName} />
                <InfoRow icon="git-branch-outline" label="Version" value={release.version} />
                <InfoRow icon="logo-android" label="Platform" value={release.platform} />
                <InfoRow icon="document-outline" label="File" value={release.filename} mono />
                <InfoRow icon="archive-outline" label="Size" value={release.sizeLabel || '—'} />
                <InfoRow icon="calendar-outline" label="Released" value={release.updatedLabel || '—'} />
                <InfoRow icon="phone-portrait-outline" label="Requires" value={release.minimumAndroid} />
              </Card>

              {release.sha256 ? (
                <Card style={{ marginBottom: spacing.lg }}>
                  <AppText variant="caption" color={colors.goldDeep} style={{ marginBottom: 6 }}>
                    SHA-256 checksum
                  </AppText>
                  <AppText variant="tiny" color={colors.textSoft} selectable style={{ fontFamily: fonts.sansSemi, lineHeight: 17, letterSpacing: 0.3 }}>
                    {release.sha256}
                  </AppText>
                  <AppText variant="small" color={colors.muted} style={{ marginTop: 8 }}>
                    Optional: compare this fingerprint with the APK file to confirm the download was not altered.
                  </AppText>
                </Card>
              ) : null}

              {/* Install steps */}
              <SectionTitle eyebrow="Before you install" title="How to install" />
              <Card style={{ marginBottom: spacing.lg }}>
                {release.installSteps.map((step, index) => (
                  <View
                    key={index}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'flex-start',
                      paddingVertical: 10,
                      borderTopWidth: index === 0 ? 0 : 1,
                      borderTopColor: colors.line
                    }}
                  >
                    <View
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 13,
                        backgroundColor: colors.ink,
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginRight: 12
                      }}
                    >
                      <AppText variant="tiny" color={colors.gold} style={{ fontFamily: fonts.sansBold }}>
                        {index + 1}
                      </AppText>
                    </View>
                    <AppText variant="small" color={colors.textSoft} style={{ flex: 1, lineHeight: 20 }}>
                      {step}
                    </AppText>
                  </View>
                ))}
              </Card>

              <Notice
                tone="info"
                icon="shield-checkmark-outline"
                title="Distributed directly by ÉCHO"
                message="This app is for ÉCHO staff only and is installed outside the Play Store. Never share your password or install an APK from any link other than this page."
              />
            </>
          ) : null}
        </Body>
      </ScrollView>
    </View>
  );
}
