// 地图展示组件：纯地图 + 标记 + 图层切换按钮（右下角）。
// 坐标显示和操作按钮已移至 index.tsx App 层；顶部工具栏已统一到 index.tsx。

import {
  useEffect,
  useObservable,
  Map,
  Marker,
  MapUserLocationButton,
  MapCompass,
  MapScaleView,
  VStack,
  HStack,
  Button,
  Spacer,
  RoundedRectangle,
  Image,
  ZStack,
  type MapSelectionValue,
} from "scripting";
import type { AppSettings, Coordinate, ActiveLocation, MapLayerId } from "../types";
import { DEFAULT_SPAN } from "../constants";
import { loadActiveCache, saveActiveCache } from "../utils/storage";
import { queryDevice } from "../api/deviceApi";

// 从 MapCameraPosition 中提取中心坐标
function getCoordFromPosition(pos: MapCameraPosition): Coordinate | null {
  if (pos.region) return { latitude: pos.region.center.latitude, longitude: pos.region.center.longitude };
  if (pos.camera) return { latitude: pos.camera.centerCoordinate.latitude, longitude: pos.camera.centerCoordinate.longitude };
  if (pos.rect) return { latitude: pos.rect.center.latitude, longitude: pos.rect.center.longitude };
  if (pos.item) return { latitude: pos.item.coordinate.latitude, longitude: pos.item.coordinate.longitude };
  return null;
}

interface MapPageProps {
  settings: AppSettings;
  pendingCoord: Observable<Coordinate | null>;
  coordLat: Observable<number>;
  coordLng: Observable<number>;
  coordReady: Observable<boolean>;
  deviceOperationVersion: Observable<number>;
  selectionVersion: Observable<number>;
  layer: Observable<MapLayerId>;
  onCycleLayer: () => void;
  onCoordChange: (lat: number, lng: number) => void;
  onActiveLocChange: (loc: ActiveLocation | null) => void;
  onDeviceStatusChange: (status: "checking" | "saved" | "empty" | "error") => void;
  onCacheWarning: () => void;
}

export function MapPage({
  settings,
  pendingCoord,
  coordLat,
  coordLng,
  coordReady,
  deviceOperationVersion,
  selectionVersion,
  layer,
  onCycleLayer,
  onCoordChange,
  onActiveLocChange,
  onDeviceStatusChange,
  onCacheWarning,
}: MapPageProps) {
  const initialActive = loadActiveCache(settings.saveApi);

  // 相机位置：有缓存坐标则用缓存，否则 automatic
  const cameraPosition = useObservable<MapCameraPosition>(
    initialActive
      ? MapCameraPosition.region({
          center: { latitude: initialActive.latitude, longitude: initialActive.longitude },
          span: { latitudeDelta: DEFAULT_SPAN.latitudeDelta, longitudeDelta: DEFAULT_SPAN.longitudeDelta },
        })
      : MapCameraPosition.automatic(),
  );



  // POI 选点
  const mapSelection = useObservable<MapSelectionValue | null>(null);

  // 移动地图中心
  function moveCameraTo(lat: number, lng: number) {
    cameraPosition.setValue(
      MapCameraPosition.region({
        center: { latitude: lat, longitude: lng },
        span: { latitudeDelta: DEFAULT_SPAN.latitudeDelta, longitudeDelta: DEFAULT_SPAN.longitudeDelta },
      }),
    );
  }

  // 相机为双向 Observable：用户平移时立即更新选点，无需轮询。
  useEffect(() => {
    const update = (position: MapCameraPosition) => {
      const coordinate = getCoordFromPosition(position);
      if (coordinate) onCoordChange(coordinate.latitude, coordinate.longitude);
    };
    cameraPosition.subscribe(update);
    return () => cameraPosition.unsubscribe(update);
  }, []);

  // 外部跳转（搜索/收藏/链接解析）— 使用 subscribe 保证可靠监听
  useEffect(() => {
    const cb = (target: Coordinate | null) => {
      if (target) {
        moveCameraTo(target.latitude, target.longitude);
        onCoordChange(target.latitude, target.longitude);
        pendingCoord.setValue(null);
      }
    };
    pendingCoord.subscribe(cb);
    return () => pendingCoord.unsubscribe(cb);
  }, []);

  // POI 选点 — 使用 subscribe 保证可靠监听
  useEffect(() => {
    const cb = (sel: MapSelectionValue | null) => {
      if (sel && sel.type === "feature" && sel.coordinate) {
        moveCameraTo(sel.coordinate.latitude, sel.coordinate.longitude);
        onCoordChange(sel.coordinate.latitude, sel.coordinate.longitude);
      }
    };
    mapSelection.subscribe(cb);
    return () => mapSelection.unsubscribe(cb);
  }, []);

  // 启动及接口地址变更时查询设备。旧请求、保存/清除后的过期响应不得覆盖当前状态。
  useEffect(() => {
    let cancelled = false;
    const api = settings.saveApi;
    const operationAtStart = deviceOperationVersion.value;
    const selectionAtStart = selectionVersion.value;
    const isCurrent = () => !cancelled && deviceOperationVersion.value === operationAtStart;

    (async () => {
      const cached = loadActiveCache(api);
      onDeviceStatusChange("checking");
      try {
        const loc = await queryDevice(api);
        if (!isCurrent()) return;
        onActiveLocChange(loc);
        onDeviceStatusChange(loc ? "saved" : "empty");
        if (!saveActiveCache(loc, api)) onCacheWarning();
        if (loc && selectionVersion.value === selectionAtStart) {
          moveCameraTo(loc.latitude, loc.longitude);
          onCoordChange(loc.latitude, loc.longitude);
          return;
        }
        if (!loc && !cached && selectionVersion.value === selectionAtStart) {
          try {
            const gps = await Location.requestCurrent({ forceRequest: true });
            if (gps && isCurrent() && selectionVersion.value === selectionAtStart) {
              moveCameraTo(gps.latitude, gps.longitude);
              onCoordChange(gps.latitude, gps.longitude);
            }
          } catch { /* GPS 失败不改变已确认的设备空记录状态。 */ }
        }
      } catch {
        if (isCurrent()) {
          onActiveLocChange(null);
          onDeviceStatusChange("error");
        }
      }
    })();
    return () => { cancelled = true; };
  }, [settings.saveApi]);

  const mapStyle = layerToStyle(layer.value);

  // 图层对应图标
  function layerIcon(id: MapLayerId): string {
    switch (id) {
      case "imagery": return "globe.europe.africa.fill";
      case "hybrid": return "map.fill";
      case "standard":
      default: return "map";
    }
  }

  return (
    <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      {/* 地图（全屏，无工具栏覆盖） */}
      <Map
        cameraPosition={cameraPosition}
        selection={mapSelection}
        featureSelectionAccessory={null}
        mapStyle={mapStyle}
        controls={
          <>
            <MapCompass />
            <MapScaleView />
          </>
        }
      >
        {/* 坐标就绪后才显示标记；(0,0) 也是合法坐标 */}
        {coordReady.value && (
          <Marker
            coordinate={{ latitude: coordLat.value, longitude: coordLng.value }}
            tint="systemRed"
            systemImage="mappin.circle.fill"
          />
        )}
      </Map>


    </ZStack>
  );
}

function layerToStyle(layer: MapLayerId) {
  switch (layer) {
    case "imagery":
      return { style: "imagery" as const, elevation: "realistic" as const };
    case "hybrid":
      return { style: "hybrid" as const, elevation: "realistic" as const, showsTraffic: true };
    case "standard":
    default:
      return { style: "standard" as const, showsTraffic: true };
  }
}
