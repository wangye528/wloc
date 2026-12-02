// WLOC 虚拟定位控制面板 — 入口
// 在地图上选取坐标，通过设备代理模块写入虚拟定位。
//
// 坐标显示和操作按钮在 App 层渲染（与 Map 平级），避免 Map 的 SwiftUI 渲染隔离。

import {
  Script,
  Navigation,
  useObservable,
  useState,
  ZStack,
  VStack,
  HStack,
  Text,
  Spacer,
  RoundedRectangle,
  Image,
  Button,
  type VirtualNode,
  type Color,
} from "scripting";
import type { AppSettings, Coordinate, FavoriteLocation, ActiveLocation, MapLayerId } from "./types";
import {
  loadFavorites,
  addFavorite,
  removeFavorite,
  clearFavorites,
  loadSettings,
  saveSettings,
  saveActiveCache,
} from "./utils/storage";
import { MapPage } from "./pages/MapPage";
import { SettingsPage } from "./pages/SettingsPage";
import { FavoritesPage } from "./pages/FavoritesPage";
import { parseAndConvert } from "./utils/coords";

type SheetKind = "settings" | "favorites" | null;

function App() {
  const dismiss = Navigation.useDismiss();
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [favorites, setFavorites] = useState<FavoriteLocation[]>(() => loadFavorites());

  // 当前选点（来自搜索/链接解析/收藏），供 MapPage 监听并跳转
  const pendingCoord = useObservable<Coordinate | null>(null);

  // ====== 坐标状态（App 层管理） ======
  const coordLat = useObservable(0);
  const coordLng = useObservable(0);
  const coordReady = useObservable(false);
  const activeLoc = useObservable<ActiveLocation | null>(null);
  const deviceStatus = useObservable<"checking" | "saved" | "empty" | "error">("checking");
  const deviceOperationVersion = useObservable(0);
  const deviceBusy = useObservable(false);
  const selectionVersion = useObservable(0);

  // ====== 图层状态（App 层管理） ======
  const layer = useObservable<MapLayerId>(settings.defaultLayer);

  // Sheet 呈现状态
  const sheetKind = useObservable<SheetKind>(null);
  const showSheet = useObservable(false);



  // Toast
  const toastMsg = useObservable("");
  const showToast = useObservable(false);

  // Error
  const errorMsg = useObservable("");
  const showError = useObservable(false);

  function fireToast(msg: string) {
    toastMsg.setValue(msg);
    showToast.setValue(true);
  }

  function showErrorAlert(msg: string) {
    errorMsg.setValue(msg);
    showError.setValue(true);
  }

  function openSheet(kind: SheetKind) {
    sheetKind.setValue(kind);
    showSheet.setValue(true);
  }

  function closeSheet() {
    showSheet.setValue(false);
    setTimeout(() => sheetKind.setValue(null), 200);
  }

  function handleCloseApp() {
    dismiss();
  }

  // 图层循环切换
  function cycleLayer() {
    const layers: MapLayerId[] = ["standard", "imagery", "hybrid"];
    const idx = layers.indexOf(layer.value);
    layer.setValue(layers[(idx + 1) % layers.length]);
  }

  // 图层对应图标
  function layerIcon(id: MapLayerId): string {
    switch (id) {
      case "imagery": return "globe.europe.africa.fill";
      case "hybrid": return "map.fill";
      case "standard":
      default: return "map";
    }
  }

  // 选点：用户事件处理器内直接更新坐标 observable → 保证 UI 刷新
  function handlePick(coord: Coordinate) {
    selectionVersion.setValue(selectionVersion.value + 1);
    coordLat.setValue(coord.latitude);
    coordLng.setValue(coord.longitude);
    coordReady.setValue(true);
    pendingCoord.setValue(coord);
    closeSheet();
    fireToast("已定位到该坐标");
  }

  // 手势平移后 MapPage 通过此回调上报坐标变化
  function handleCoordChange(lat: number, lng: number) {
    selectionVersion.setValue(selectionVersion.value + 1);
    coordLat.setValue(lat);
    coordLng.setValue(lng);
    coordReady.setValue(true);
  }

  // MapPage 启动后上报设备生效坐标
  function handleActiveLocChange(loc: ActiveLocation | null) {
    activeLoc.setValue(loc);
  }

  async function handleAddFavorite(coord: Coordinate) {
    if (!coordReady.value) {
      showErrorAlert("请先在地图上选择一个位置");
      return;
    }
    const name = await Dialog.prompt({
      title: "收藏此位置",
      message: `经度 ${coord.longitude.toFixed(6)}  纬度 ${coord.latitude.toFixed(6)}`,
      defaultValue: "我的收藏",
      placeholder: "备注名称（如：公司、家）",
      selectAll: true,
      confirmLabel: "保存",
      cancelLabel: "取消",
    });
    if (name == null) return;
    const trimmed = name.trim();
    if (trimmed) {
      try {
        const list = addFavorite(trimmed, coord.latitude, coord.longitude);
        setFavorites(list);
        fireToast(`已收藏：${trimmed}`);
      } catch (e) {
        showErrorAlert(e instanceof Error ? e.message : String(e));
      }
    }
  }

  async function handleLinkParse() {
    const rawUrl = await Dialog.prompt({
      title: "解析地图链接或坐标",
      message: "支持 苹果/Google/高德/百度 地图链接，或纬度,经度文本。地图坐标按来源转换为 WGS-84，短链和百度使用你的解析服务。", 
      placeholder: "在此粘贴地图链接或经纬度",
      selectAll: true,
      confirmLabel: "解析并定位",
      cancelLabel: "取消",
    });
    if (rawUrl == null) return;
    const trimmed = rawUrl.trim();
    if (!trimmed) return;
    try {
      const result = await parseAndConvert(trimmed);
      handlePick({ latitude: result.latitude, longitude: result.longitude });
      fireToast(result.name ? `已定位到：${result.name}` : "已成功定位");
    } catch (e) {
      await Dialog.alert({
        title: "解析失败",
        message: e instanceof Error ? e.message : String(e),
        buttonLabel: "好",
      });
    }
  }

  // 从系统地图选点
  async function handlePickFromMap() {
    try {
      const picked = await Location.pickFromMap();
      if (picked) {
        handlePick({ latitude: picked.latitude, longitude: picked.longitude });
      }
    } catch (e) {
      showErrorAlert(`选点失败：${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // 获取当前GPS定位
  async function handleCurrentLocation() {
    try {
      const gps = await Location.requestCurrent({ forceRequest: true });
      if (gps) {
        handlePick({ latitude: gps.latitude, longitude: gps.longitude });
        fireToast("已定位到当前位置");
      }
    } catch (e) {
      showErrorAlert(`定位失败：${e instanceof Error ? e.message : String(e)}`);
    }
  }

  function handleSaveSettings(next: AppSettings) {
    if (!saveSettings(next)) {
      showErrorAlert("设置未能写入本地存储，请检查输入后重试");
      return;
    }
    const apiChanged = next.saveApi.trim() !== settings.saveApi.trim();
    if (apiChanged) {
      deviceOperationVersion.setValue(deviceOperationVersion.value + 1);
      activeLoc.setValue(null);
      deviceStatus.setValue("checking");
      saveActiveCache(null, settings.saveApi);
    }
    setSettings(next);
    layer.setValue(next.defaultLayer);
    closeSheet();
    fireToast(apiChanged ? "设置已保存，正在查询新接口" : "设置已保存");
  }

  function handleDeleteFav(id: string) {
    try {
      const list = removeFavorite(id);
      setFavorites(list);
      fireToast("已删除");
    } catch (e) {
      showErrorAlert(e instanceof Error ? e.message : String(e));
    }
  }

  function handleClearAllFav() {
    if (!clearFavorites()) {
      showErrorAlert("清空收藏失败：本地存储不可写");
      return;
    }
    setFavorites([]);
    fireToast("已清空收藏");
  }

  // 储存到设备
  async function handleSave() {
    if (deviceBusy.value) return;
    if (!coordReady.value) {
      showErrorAlert("请先在地图上选择一个位置");
      return;
    }
    const saveApi = settings.saveApi;
    const latitude = coordLat.value;
    const longitude = coordLng.value;
    const operationId = deviceOperationVersion.value + 1;
    deviceOperationVersion.setValue(operationId);
    deviceBusy.setValue(true);
    try {
      const { saveToDevice } = await import("./api/deviceApi");
      const loc = await saveToDevice(saveApi, latitude, longitude, settings.accuracy);
      if (deviceOperationVersion.value !== operationId || settings.saveApi !== saveApi) return;
      activeLoc.setValue(loc);
      deviceStatus.setValue("saved");
      if (saveActiveCache(loc, saveApi)) fireToast("✓ 坐标已写入设备，下次定位生效");
      else fireToast("设备已写入坐标，但本地缓存写入失败");
    } catch (e) {
      if (deviceOperationVersion.value === operationId && settings.saveApi === saveApi) {
        activeLoc.setValue(null);
        deviceStatus.setValue("error");
        showErrorAlert(`储存失败：${e instanceof Error ? e.message : String(e)}\n请检查 WLOC 模块配置`);
      }
    } finally {
      deviceBusy.setValue(false);
    }
  }

  // 清除设备坐标
  async function handleClear() {
    if (deviceBusy.value) return;
    const saveApi = settings.saveApi;
    const operationId = deviceOperationVersion.value + 1;
    deviceOperationVersion.setValue(operationId);
    deviceBusy.setValue(true);
    try {
      const { clearDevice } = await import("./api/deviceApi");
      await clearDevice(saveApi);
      if (deviceOperationVersion.value !== operationId || settings.saveApi !== saveApi) return;
      activeLoc.setValue(null);
      deviceStatus.setValue("empty");
      if (saveActiveCache(null, saveApi)) fireToast("已清除设备坐标");
      else fireToast("设备坐标已清除，但本地缓存同步失败");
    } catch (e) {
      if (deviceOperationVersion.value === operationId && settings.saveApi === saveApi) {
        activeLoc.setValue(null);
        deviceStatus.setValue("error");
        showErrorAlert(`清除失败：${e instanceof Error ? e.message : String(e)}`);
      }
    } finally {
      deviceBusy.setValue(false);
    }
  }

  // 构造当前 sheet 内容
  function buildSheetContent(kind: SheetKind): VirtualNode | null {
    switch (kind) {
      case "settings":
        return <SettingsPage settings={settings} onSave={handleSaveSettings} />;
      case "favorites":
        return (
          <FavoritesPage
            favorites={favorites}
            active={activeLoc.value}
            onPick={(coord: Coordinate) => handlePick(coord)}
            onDelete={handleDeleteFav}
            onClearAll={handleClearAllFav}
          />
        );
      default:
        return null;
    }
  }

  const sheetContent = buildSheetContent(sheetKind.value);
  const loc = activeLoc.value;

  // 统一顶部悬浮按钮样式
  const topBtnSize = 24;
  const topBtnPadding = 9;
  const topBtnRadius = (topBtnSize + topBtnPadding * 2) / 2;

  function topBtn(icon: string, tint: Color, action: () => void) {
    return (
      <Button action={action}>
        <Image
          systemName={icon}
          foregroundStyle={tint}
          frame={{ width: topBtnSize, height: topBtnSize }}
          padding={topBtnPadding}
          background={<RoundedRectangle cornerRadius={topBtnRadius} fill="rgba(255,255,255,0.96)" />}
          shadow={{ color: "rgba(0,0,0,0.08)", radius: 4, y: 2 }}
        />
      </Button>
    );
  }

  return (
    <ZStack
      sheet={
        sheetKind.value && sheetContent
          ? { content: sheetContent, isPresented: showSheet }
          : undefined
      }
      alert={{
        title: "提示",
        message: <Text>{errorMsg.value}</Text>,
        actions: <Button title="好" action={() => showError.setValue(false)} />,
        isPresented: showError,
      }}
      toast={
        toastMsg.value
          ? { message: toastMsg.value, isPresented: showToast, position: "top", duration: 2.5 }
          : undefined
      }
    >
      {/* 地图（不再包含顶部工具栏） */}
      <MapPage
        settings={settings}
        pendingCoord={pendingCoord}
        coordLat={coordLat}
        coordLng={coordLng}
        coordReady={coordReady}
        deviceOperationVersion={deviceOperationVersion}
        selectionVersion={selectionVersion}
        layer={layer}
        onCycleLayer={cycleLayer}
        onCoordChange={handleCoordChange}
        onActiveLocChange={handleActiveLocChange}
        onDeviceStatusChange={(status) => deviceStatus.setValue(status)}
        onCacheWarning={() => fireToast("设备查询成功，但本地缓存同步失败")}
      />

      {/* 顶部统一工具栏 */}
      <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }} alignment="leading">
        {/* 第一行：左侧 + 右侧水平对齐 */}
        <HStack spacing={8} padding={{ top: 12, leading: 16, trailing: 16 }}>
          {/* 左侧：关闭 + 图层切换 */}
          {topBtn("xmark", "systemRed", handleCloseApp)}
          {topBtn(layerIcon(layer.value), "label", cycleLayer)}
          <Spacer />
          {/* 右侧：选点 + 解析 + 收藏 + 设置 */}
          {topBtn("mappin.and.ellipse", "label", handlePickFromMap)}
          {topBtn("link", "label", handleLinkParse)}
          {topBtn(favorites.length > 0 ? "star.fill" : "star", favorites.length > 0 ? "systemYellow" : "label", () => openSheet("favorites"))}
          {topBtn("gearshape", "label", () => openSheet("settings"))}
        </HStack>
        {/* 第二行：当前定位按钮（右对齐） */}
        <HStack frame={{ maxWidth: "infinity" }} padding={{ trailing: 16 }}>
          <Spacer />
          {topBtn("location", "systemBlue", handleCurrentLocation)}
        </HStack>
        <Spacer />
      </VStack>

      {/* 底部坐标面板（圆角悬浮框） */}
      <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }} alignment="leading" padding={{ leading: 16, trailing: 16, bottom: 0 }}>
        <Spacer />
        <VStack
          alignment="leading"
          spacing={12}
          padding={{ top: 16, bottom: 16, leading: 16, trailing: 16 }}
          frame={{ maxWidth: "infinity" }}
          background={
            <RoundedRectangle cornerRadius={24} fill="white" />
          }
          shadow={{ color: "rgba(0,0,0,0.15)", radius: 20, y: -5 }}
          clipShape={{ type: "rect", cornerRadius: 24 }}
        >
          {/* 第1行：当前坐标标题 */}
          <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
            <Image systemName="mappin.and.ellipse" foregroundStyle="systemRed" font="subheadline" />
            <Text font="headline" foregroundStyle="label">
              当前坐标
            </Text>
          </HStack>

          {/* 第2行：坐标数据 */}
          <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
{/*             <Image systemName="location" foregroundStyle="systemBlue" font="body" /> */}
            <Text font="subheadline" foregroundStyle="secondaryLabel">
              {coordReady.value
                ? `经度 ${coordLng.value.toFixed(6)}  纬度 ${coordLat.value.toFixed(6)}`
                : "请通过选点或地图移动来选择坐标"}
            </Text>
          </HStack>

          {/* 第3行：功能按钮（胶囊样式） */}
          <HStack spacing={12} frame={{ maxWidth: "infinity" }}>
            <Button
              action={handleSave}
              frame={{ maxWidth: "infinity" }}
              background={{ style: "systemBlue", shape: "capsule" }}
              tint="white"
            >
              <HStack spacing={6} padding={{ vertical: 10, leading: 16, trailing: 20 }}>
                <Image systemName="square.and.arrow.down" font="subheadline" />
                <Text font="subheadline" fontWeight="medium">{deviceBusy.value ? "处理中…" : "储存到设备"}</Text>
              </HStack>
            </Button>
            <Button
              action={() => handleAddFavorite({ latitude: coordLat.value, longitude: coordLng.value })}
              frame={{ maxWidth: "infinity" }}
              background={{ style: "systemOrange", shape: "capsule" }}
              tint="white"
            >
              <HStack spacing={6} padding={{ vertical: 10, leading: 16, trailing: 20 }}>
                <Image systemName="star" font="subheadline" />
                <Text font="subheadline" fontWeight="medium">收藏</Text>
              </HStack>
            </Button>
          </HStack>

          {/* 第4行：保存坐标状态 */}
          <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
            {loc ? (
              <>
                <Image systemName="checkmark.circle.fill" foregroundStyle="systemGreen" font="subheadline" />
                <Text font="subheadline" foregroundStyle="systemGreen">
                  经度 {loc.longitude.toFixed(6)} 纬度 {loc.latitude.toFixed(6)} {loc.accuracy ? `精度 ${loc.accuracy}m` : ""}
                </Text>
                <Spacer />
                <Button action={handleClear}>
                  <Image systemName="trash" foregroundStyle="systemRed" font="subheadline" />
                </Button>
              </>
            ) : (
              <>
                <Image systemName={deviceStatus.value === "error" ? "exclamationmark.triangle" : deviceStatus.value === "checking" ? "arrow.triangle.2.circlepath" : "location.slash"} foregroundStyle={deviceStatus.value === "error" ? "systemOrange" : "tertiaryLabel"} font="subheadline" />
                <Text font="subheadline" foregroundStyle={deviceStatus.value === "error" ? "systemOrange" : "tertiaryLabel"}>
                  {deviceStatus.value === "checking" ? "正在查询设备坐标…" : deviceStatus.value === "error" ? "无法确认设备坐标，请检查代理" : "设备无已保存坐标"}
                </Text>
              </>
            )}
          </HStack>
        </VStack>
      </VStack>
    </ZStack>
  );
}

const run = async () => {
  await Navigation.present({ element: <App />, modalPresentationStyle: "fullScreen" });
  Script.exit();
};

run();
