import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import { Bouquet, buildBouquetScene } from '../engine/bouquet';
import type { BouquetSceneInput } from '../engine/types';

export interface BouquetCanvasHandle {
  exportPng: (maxEdge?: number) => string | null;
  screenToWorldOffset: (clientX: number, clientY: number) => { dx: number; dy: number };
}

export interface BouquetCanvasProps {
  scene: BouquetSceneInput | null;
  selectedUid: number | null;
  onSelect: (uid: number | null) => void;
  onMoveEnd: (uid: number, dx: number, dy: number) => void;
  onDropProduct?: (productKey: string, clientX: number, clientY: number) => void;
  className?: string;
}

export const BouquetCanvas = forwardRef<BouquetCanvasHandle, BouquetCanvasProps>(
  function BouquetCanvas(
    { scene, selectedUid, onSelect, onMoveEnd, onDropProduct, className },
    ref,
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const engineRef = useRef<Bouquet | null>(null);
    const [dragOver, setDragOver] = useState(false);

    const onSelectRef = useRef(onSelect);
    const onMoveEndRef = useRef(onMoveEnd);
    onSelectRef.current = onSelect;
    onMoveEndRef.current = onMoveEnd;

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const engine = new Bouquet(canvas, {
        root: '/assets/',
        onSelect: (uid) => onSelectRef.current(uid),
        onMoveEnd: (uid, dx, dy) => onMoveEndRef.current(uid, dx, dy),
      });
      engineRef.current = engine;

      return () => {
        engine.destroy();
        if (engineRef.current === engine) {
          engineRef.current = null;
        }
      };
    }, []);

    useEffect(() => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.setScene(scene ? buildBouquetScene(scene) : null);
    }, [scene]);

    useEffect(() => {
      engineRef.current?.setSelectedUid(selectedUid);
    }, [selectedUid]);

    useImperativeHandle(
      ref,
      () => ({
        exportPng: (maxEdge = 900) => engineRef.current?.exportPng(maxEdge) ?? null,
        screenToWorldOffset: (clientX: number, clientY: number) =>
          engineRef.current?.screenToWorldOffset(clientX, clientY) ?? { dx: 0, dy: 0 },
      }),
      [],
    );

    const handleDragOver = (e: DragEvent<HTMLCanvasElement>) => {
      if (
        e.dataTransfer.types.includes('text/flower-key') ||
        e.dataTransfer.types.includes('text/plain')
      ) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        if (!dragOver) setDragOver(true);
      }
    };

    const handleDragLeave = () => {
      if (dragOver) setDragOver(false);
    };

    const handleDrop = (e: DragEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      if (dragOver) setDragOver(false);
      const key =
        e.dataTransfer.getData('text/flower-key') ||
        e.dataTransfer.getData('text/plain');
      if (key && onDropProduct) {
        onDropProduct(key, e.clientX, e.clientY);
      }
    };

    return (
      <canvas
        ref={canvasRef}
        className={className}
        data-drag-over={dragOver ? 'true' : undefined}
        aria-label="Khung thiết kế bó hoa"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          touchAction: 'none',
        }}
      />
    );
  },
);
