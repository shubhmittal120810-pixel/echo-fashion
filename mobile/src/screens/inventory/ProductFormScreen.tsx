import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Switch, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  IconButton,
  LoadingView,
  Notice,
  PageHeader,
  SectionTitle,
  TextField,
  colors,
  radii,
  spacing
} from '../../components/ui';
import { useResource } from '../../hooks/useResource';
import { errorMessage, inventoryApi, type ProductPayload } from '../../api/api';
import type { AppStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<AppStackParamList, 'ProductForm'>;

interface DraftVariant {
  key: string;
  size: string;
  color: string;
  colorHex: string;
  stock: string;
}

const SKU_RE = /^[A-Za-z0-9._/-]{2,40}$/;
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const PRICE_RE = /^\d{1,8}(\.\d{1,2})?$/;
const URL_RE = /^https?:\/\/[^\s]+$/i;

function parseWhole(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,6}$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function ProductFormScreen({ navigation, route }: Props) {
  const productId = route.params?.productId;
  const editing = Boolean(productId);
  const res = useResource(() => (productId ? inventoryApi.product(productId) : Promise.resolve(null)), [productId]);
  const [hydrated, setHydrated] = useState(!editing);
  const keyCounter = useRef(0);
  const newKey = () => `v-${Date.now()}-${keyCounter.current++}`;

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState('');
  const [priceText, setPriceText] = useState('');
  const [thresholdText, setThresholdText] = useState('5');
  const [imageUrl, setImageUrl] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [variants, setVariants] = useState<DraftVariant[]>([
    { key: newKey(), size: '', color: '', colorHex: '', stock: '0' }
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (editing && res.data && !hydrated) {
      const p = res.data.product;
      setName(p.name);
      setSku(p.sku);
      setCategory(p.category);
      setPriceText(String(p.price));
      setThresholdText(String(p.lowStockThreshold));
      setImageUrl(p.imageUrl || '');
      setDescription(p.description || '');
      setIsActive(p.isActive);
      setHydrated(true);
    }
  }, [editing, res.data, hydrated]);

  const updateVariant = (key: string, patch: Partial<DraftVariant>) => {
    setVariants((prev) => prev.map((v) => (v.key === key ? { ...v, ...patch } : v)));
  };

  const addVariantRow = () => {
    setVariants((prev) => [...prev, { key: newKey(), size: '', color: '', colorHex: '', stock: '0' }]);
  };

  const removeVariantRow = (key: string) => {
    setVariants((prev) => (prev.length <= 1 ? prev : prev.filter((v) => v.key !== key)));
  };

  const submit = async () => {
    if (busy) return;
    setError(null);

    if (name.trim().length < 2) return setError('Enter a product name (at least 2 characters).');
    if (!editing && !SKU_RE.test(sku.trim())) {
      return setError('SKU must be 2–40 characters using letters, numbers, dots, dashes, slashes or underscores.');
    }
    const cleanCategory = category.trim() || 'Apparel';
    if (cleanCategory.length < 2) return setError('Enter a category (or leave it blank for “Apparel”).');
    if (!PRICE_RE.test(priceText.trim())) return setError('Enter the price as a number, for example 2499 or 2499.50.');
    const price = Number(priceText.trim());
    if (!Number.isFinite(price) || price < 0 || price > 10000000) return setError('Price must be between 0 and 1,00,00,000.');

    const threshold = thresholdText.trim() === '' ? 5 : parseWhole(thresholdText);
    if (threshold === null || threshold > 1000) return setError('Low-stock threshold must be a whole number between 0 and 1000.');

    const image = imageUrl.trim();
    if (image && !URL_RE.test(image)) return setError('Image URL must start with http:// or https://');
    if (description.length > 2000) return setError('Description cannot exceed 2000 characters.');

    let payload: ProductPayload;
    if (editing) {
      payload = {
        name: name.trim(),
        category: cleanCategory,
        description: description.trim(),
        price,
        imageUrl: image || null,
        lowStockThreshold: threshold,
        isActive
      };
    } else {
      if (variants.length < 1) return setError('Add at least one size and colour variant.');
      const seen = new Set<string>();
      const cleanVariants: NonNullable<ProductPayload['variants']> = [];
      for (let i = 0; i < variants.length; i += 1) {
        const v = variants[i];
        const n = i + 1;
        if (!v.size.trim()) return setError(`Variant ${n}: enter a size.`);
        if (!v.color.trim()) return setError(`Variant ${n}: enter a colour.`);
        const hex = v.colorHex.trim();
        if (hex && !HEX_RE.test(hex)) return setError(`Variant ${n}: colour hex must look like #1A1A1A.`);
        const stock = parseWhole(v.stock);
        if (stock === null || stock > 100000) return setError(`Variant ${n}: enter opening stock as a whole number between 0 and 100,000.`);
        const dedupeKey = `${v.size.trim().toLowerCase()}|${v.color.trim().toLowerCase()}`;
        if (seen.has(dedupeKey)) return setError(`Variant ${n}: duplicate ${v.size.trim()} / ${v.color.trim()} combination.`);
        seen.add(dedupeKey);
        cleanVariants.push({ size: v.size.trim(), color: v.color.trim(), colorHex: hex || null, stock });
      }
      payload = {
        sku: sku.trim().toUpperCase(),
        name: name.trim(),
        category: cleanCategory,
        description: description.trim(),
        price,
        imageUrl: image || null,
        lowStockThreshold: threshold,
        variants: cleanVariants
      };
    }

    setBusy(true);
    try {
      if (editing && productId) {
        const result = await inventoryApi.updateProduct(productId, payload);
        Alert.alert('Product updated', result.changed ? 'Your changes are live in the catalogue.' : 'Nothing needed changing.', [
          { text: 'Done', onPress: () => navigation.goBack() }
        ]);
      } else {
        const result = await inventoryApi.createProduct(payload);
        Alert.alert(
          'Product added',
          `${result.product.name} (${result.product.sku}) is live with ${result.product.variants.length} variant${result.product.variants.length === 1 ? '' : 's'} and ${result.product.totalStock} unit${result.product.totalStock === 1 ? '' : 's'} in stock.`,
          [{ text: 'Done', onPress: () => navigation.goBack() }]
        );
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const loadingExisting = editing && !hydrated;
  const loadFailed = editing && res.error && !res.data;

  return (
    <View style={{ flex: 1, backgroundColor: colors.ivory }}>
      <PageHeader
        eyebrow="Inventory management"
        title={editing ? 'Edit product' : 'Add product'}
        subtitle={editing ? 'Update catalogue details, pricing and availability.' : 'Create a product with sizes, colours and opening stock.'}
        onBack={() => navigation.goBack()}
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 18, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {error ? <Notice tone="danger" icon="alert-circle-outline" message={error} style={{ marginBottom: spacing.lg }} /> : null}

        {loadingExisting ? (
          <Card>
            <LoadingView label="Loading product…" />
          </Card>
        ) : loadFailed ? (
          <ErrorBanner message={res.error || 'Unable to load product.'} onRetry={res.reload} />
        ) : (
          <>
            <Card style={{ marginBottom: spacing.lg }}>
              <TextField label="Product name" value={name} onChangeText={setName} placeholder="e.g. Noor Handloom Kurta" maxLength={120} />
              {editing ? (
                <TextField label="SKU" value={sku} editable={false} hint="SKU is permanent and cannot be changed after creation." />
              ) : (
                <TextField
                  label="SKU"
                  value={sku}
                  onChangeText={(v) => setSku(v.toUpperCase())}
                  placeholder="e.g. ECHO-KRT-001"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={40}
                  hint="Unique code: 2–40 letters, numbers, dots, dashes, slashes or underscores."
                />
              )}
              <TextField label="Category" value={category} onChangeText={setCategory} placeholder="Apparel" maxLength={60} />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <TextField
                    label="Price (₹)"
                    value={priceText}
                    onChangeText={(v) => setPriceText(v.replace(/[^0-9.]/g, ''))}
                    placeholder="2499"
                    keyboardType="decimal-pad"
                    maxLength={12}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <TextField
                    label="Low-stock alert at"
                    value={thresholdText}
                    onChangeText={(v) => setThresholdText(v.replace(/[^0-9]/g, '').slice(0, 4))}
                    placeholder="5"
                    keyboardType="number-pad"
                    hint="Units per variant"
                  />
                </View>
              </View>
              <TextField
                label="Description (optional)"
                value={description}
                onChangeText={setDescription}
                placeholder="Fabric, fit, care instructions…"
                multiline
                maxLength={2000}
              />
              <TextField
                label="Image URL (optional)"
                value={imageUrl}
                onChangeText={setImageUrl}
                placeholder="https://…"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                hint="Link to a product photo. Leave blank to use the ÉCHO placeholder."
                containerStyle={{ marginBottom: 0 }}
              />
            </Card>

            {editing ? (
              <Card style={{ marginBottom: spacing.lg }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={{ flex: 1, paddingRight: 12 }}>
                    <AppText variant="bodySemi">Product is active</AppText>
                    <AppText variant="small" color={colors.muted} style={{ marginTop: 2 }}>
                      Inactive products are hidden from the catalogue and cannot be sold or have stock requested.
                    </AppText>
                  </View>
                  <Switch
                    value={isActive}
                    onValueChange={setIsActive}
                    trackColor={{ false: colors.lineStrong, true: colors.gold }}
                    thumbColor={colors.paper}
                  />
                </View>
                <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 14 }} />
                <AppText variant="small" color={colors.muted}>
                  Sizes, colours and stock are managed from the product page after saving.
                </AppText>
              </Card>
            ) : (
              <>
                <SectionTitle eyebrow="Sizes, colours & opening stock" title="Variants" />
                {variants.map((v, index) => (
                  <Card key={v.key} style={{ marginBottom: spacing.md }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                      <AppText variant="caption" color={colors.goldDeep}>
                        Variant {index + 1}
                      </AppText>
                      {variants.length > 1 ? (
                        <IconButton
                          name="trash-outline"
                          onPress={() => removeVariantRow(v.key)}
                          tone="soft"
                          size={30}
                          iconSize={15}
                          accessibilityLabel={`Remove variant ${index + 1}`}
                        />
                      ) : null}
                    </View>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <View style={{ flex: 0.8 }}>
                        <TextField
                          label="Size"
                          value={v.size}
                          onChangeText={(t) => updateVariant(v.key, { size: t })}
                          placeholder="M"
                          autoCapitalize="characters"
                          maxLength={20}
                          containerStyle={{ marginBottom: spacing.sm }}
                        />
                      </View>
                      <View style={{ flex: 1.4 }}>
                        <TextField
                          label="Colour"
                          value={v.color}
                          onChangeText={(t) => updateVariant(v.key, { color: t })}
                          placeholder="Black"
                          autoCapitalize="words"
                          maxLength={30}
                          containerStyle={{ marginBottom: spacing.sm }}
                        />
                      </View>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <View style={{ flex: 1.2 }}>
                        <TextField
                          label="Colour hex (optional)"
                          value={v.colorHex}
                          onChangeText={(t) => updateVariant(v.key, { colorHex: t })}
                          placeholder="#1A1A1A"
                          autoCapitalize="characters"
                          autoCorrect={false}
                          maxLength={7}
                          containerStyle={{ marginBottom: 0 }}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <TextField
                          label="Opening stock"
                          value={v.stock}
                          onChangeText={(t) => updateVariant(v.key, { stock: t.replace(/[^0-9]/g, '').slice(0, 6) })}
                          placeholder="0"
                          keyboardType="number-pad"
                          containerStyle={{ marginBottom: 0 }}
                        />
                      </View>
                    </View>
                  </Card>
                ))}
                <Pressable
                  onPress={addVariantRow}
                  accessibilityRole="button"
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: 1.5,
                    borderStyle: 'dashed',
                    borderColor: colors.lineStrong,
                    borderRadius: radii.md,
                    paddingVertical: 13,
                    marginBottom: spacing.lg,
                    opacity: pressed ? 0.7 : 1
                  })}
                >
                  <Ionicons name="add-circle-outline" size={18} color={colors.goldDeep} style={{ marginRight: 7 }} />
                  <AppText variant="smallSemi" color={colors.goldDeep}>
                    Add another size or colour
                  </AppText>
                </Pressable>
              </>
            )}

            <Button
              label={editing ? 'Save changes' : 'Create product'}
              onPress={submit}
              loading={busy}
              icon={editing ? 'checkmark-circle-outline' : 'add-circle-outline'}
              size="lg"
            />
            <Button label="Cancel" onPress={() => navigation.goBack()} variant="ghost" disabled={busy} style={{ marginTop: 10 }} />
          </>
        )}
      </ScrollView>
    </View>
  );
}
