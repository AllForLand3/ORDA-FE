import { useId, useState } from 'react';
import type { ReactNode, Ref, RefObject } from 'react';

import { ResponsivePanel } from '@/components/layout/ResponsivePanel';

export interface MapPageLayoutProps {
  bottomNavigation?: ReactNode;
  bottomNavigationLabel?: string;
  defaultPanelOpen?: boolean;
  header?: ReactNode;
  mapContent?: ReactNode;
  mapContainerRef?: Ref<HTMLDivElement>;
  mapControls?: ReactNode;
  mapLabel?: string;
  mobileChatPlacement?: 'header' | 'below-header';
  onPanelOpenChange?: (isOpen: boolean) => void;
  mobilePanelResizable?: boolean;
  mobilePanelSwipeToClose?: boolean;
  panel: ReactNode;
  panelCloseText?: string;
  panelFooter?: ReactNode;
  panelLabel?: string;
  panelOpen?: boolean;
  panelSize?: 'content' | 'expanded';
  panelSurfaceRef?: RefObject<HTMLElement | null>;
}

export function MapPageLayout({
  bottomNavigation,
  bottomNavigationLabel = '하단 내비게이션',
  defaultPanelOpen = true,
  header,
  mapContent,
  mapContainerRef,
  mapControls,
  mapLabel = '지도 영역',
  mobileChatPlacement,
  onPanelOpenChange,
  mobilePanelResizable = false,
  mobilePanelSwipeToClose = false,
  panel,
  panelCloseText,
  panelFooter,
  panelLabel = '지도 작업 패널',
  panelOpen,
  panelSize = 'content',
  panelSurfaceRef,
}: MapPageLayoutProps) {
  const [internalPanelOpen, setInternalPanelOpen] = useState(defaultPanelOpen);
  const panelId = useId();
  const isPanelOpen = panelOpen ?? internalPanelOpen;

  const handlePanelOpenChange = (nextIsOpen: boolean) => {
    if (panelOpen === undefined) {
      setInternalPanelOpen(nextIsOpen);
    }

    onPanelOpenChange?.(nextIsOpen);
  };

  return (
    <div
      className={`orda-map-layout${bottomNavigation ? ' orda-map-layout--with-bottom-navigation' : ''}`}
      data-mobile-chat-placement={mobileChatPlacement}
    >
      {header ? <header className="orda-map-layout__header">{header}</header> : null}

      <main className="orda-map-layout__workspace" data-panel-open={isPanelOpen}>
        <ResponsivePanel
          footer={panelFooter}
          id={panelId}
          isOpen={isPanelOpen}
          label={panelLabel}
          onOpenChange={handlePanelOpenChange}
          mobileResizable={mobilePanelResizable}
          mobileSwipeToClose={mobilePanelSwipeToClose}
          closeText={panelCloseText}
          size={panelSize}
          surfaceRef={panelSurfaceRef}
        >
          {panel}
        </ResponsivePanel>

        <section aria-label={mapLabel} className="orda-map-layout__map" role="region">
          <div className="orda-map-layout__map-surface" ref={mapContainerRef}>
            {mapContent ?? (
              <div className="orda-map-layout__placeholder" role="note">
                <strong>지도 표시 영역</strong>
                <span>OpenLayers 연결 전</span>
              </div>
            )}
          </div>
          {mapControls ? (
            <div aria-label="지도 컨트롤" className="orda-map-layout__controls" role="group">
              {mapControls}
            </div>
          ) : null}
        </section>
      </main>

      {bottomNavigation ? (
        <nav aria-label={bottomNavigationLabel} className="orda-map-layout__bottom-navigation">
          {bottomNavigation}
        </nav>
      ) : null}
    </div>
  );
}
