import { Ellipse, Text, Group } from 'react-konva';
import type { BoatWithPosition, BoatPositionUpdate } from '../../types/boat';

interface Props {
  boatWithPosition: BoatWithPosition;
  isSelected: boolean;
  disabled: boolean;
  mapWidth: number;
  mapHeight: number;
  onSelect: () => void;
  onMove: (updates: BoatPositionUpdate) => void;
}

export const BoatObject = ({ boatWithPosition: { boat, position }, isSelected, disabled, mapWidth, mapHeight, onSelect, onMove }: Props) => (
  <Group x={position.x} y={position.y} rotation={position.rotation}
    draggable={!disabled} onClick={onSelect} onTap={onSelect} onDragStart={onSelect}
    onDragEnd={event => {
      const x = Math.max(0, Math.min(event.target.x(), mapWidth));
      const y = Math.max(0, Math.min(event.target.y(), mapHeight));
      // The server-confirmed state is the source of truth, including after errors.
      event.target.position({ x: position.x, y: position.y });
      onMove({ x, y });
    }}>
    <Ellipse width={position.width} height={position.height} fill={boat ? position.color : '#64748b'}
      stroke={isSelected ? '#facc15' : position.stroke_color} strokeWidth={isSelected ? 4 : position.stroke_width}
      opacity={position.is_visible ? 1 : 0.35} />
    {isSelected && <Ellipse width={position.width + 10} height={position.height + 10} stroke="#facc15" strokeWidth={1.5} dash={[4, 3]} listening={false} />}
    <Text text={boat ? String(boat.index) : '+'} fontSize={Math.min(16, position.height * 0.65)} fontStyle="bold"
      fill="white" align="center" verticalAlign="middle" width={position.width} height={position.height}
      offsetX={position.width / 2} offsetY={position.height / 2} listening={false} />
  </Group>
);
