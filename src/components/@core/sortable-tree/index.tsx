import { IconButton } from "@chakra-ui/react";
import {
  closestCenter,
  defaultDropAnimationSideEffects,
  DndContext,
  DragEndEvent,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import { LuCircleMinus, LuCirclePlus } from "react-icons/lu";

export interface SortableTreeNode {
  children?: SortableTreeNode[];
  expanded?: boolean;
  [key: string]: any;
}

interface FlatNode {
  key: string;
  node: SortableTreeNode;
  depth: number;
  hasChildren: boolean;
}

interface ComputedNode extends FlatNode {
  isLast: boolean;
  activeSpines: boolean[];
  hidden: boolean;
}

export interface GeneratedNodeProps {
  title?: React.ReactNode;
  buttons?: React.ReactNode[];
  onClick?: () => void;
  style?: React.CSSProperties;
}

interface SortableTreeProps {
  treeData: any[];
  onChange: (treeData: any[]) => void;
  canDrag?: boolean | ((row: { node: any }) => boolean);
  canDrop?: boolean | ((row: { node: any }) => boolean);
  maxDepth?: number;
  isVirtualized?: boolean;
  scaffoldBlockPxWidth?: number;
  rowHeight?: number;
  getNodeKey?: (row: { node: any; treeIndex?: number }) => string | number;
  generateNodeProps?: (row: { node: any }) => GeneratedNodeProps;
}

export function toggleExpandedForAll<T extends { children?: T[]; expanded?: boolean }>({
  treeData = [],
  expanded
}: {
  treeData?: T[];
  expanded: boolean;
}): T[] {
  return treeData.map((item) => ({
    ...item,
    expanded,
    children: item.children ? toggleExpandedForAll({ treeData: item.children, expanded }) : []
  }));
}

function defaultGetNodeKey(node: SortableTreeNode, fallbackPath: string): string {
  return String(node.id ?? node.fieldId ?? fallbackPath);
}

function flattenTree(
  items: SortableTreeNode[],
  getKey: (row: { node: any; treeIndex?: number }) => string | number,
  depth = 0,
  pathPrefix = "0"
): FlatNode[] {
  return items.reduce<FlatNode[]>((acc, item, idx) => {
    const fallbackPath = `${pathPrefix}-${idx}`;
    const key = String(getKey({ node: item, treeIndex: acc.length }) ?? fallbackPath);
    const hasChildren = Boolean(item.children?.length);
    acc.push({ key, node: item, depth, hasChildren });
    if (hasChildren && item.children) {
      acc.push(...flattenTree(item.children, getKey, depth + 1, fallbackPath));
    }
    return acc;
  }, []);
}

function unflattenTree(flatItems: FlatNode[]): SortableTreeNode[] {
  const root: SortableTreeNode[] = [];
  const stack: { item: SortableTreeNode; depth: number }[] = [];

  flatItems.forEach((flat) => {
    const node: SortableTreeNode = { ...flat.node, children: [] };
    while (stack.length > 0 && stack[stack.length - 1].depth >= flat.depth) {
      stack.pop();
    }

    if (stack.length === 0) {
      root.push(node);
    } else {
      const parent = stack[stack.length - 1].item;
      if (!parent.children) parent.children = [];
      parent.children.push(node);
    }
    stack.push({ item: node, depth: flat.depth });
  });

  return root;
}

function getChildCount(items: FlatNode[], index: number): number {
  let count = 0;
  const parentDepth = items[index].depth;
  for (let i = index + 1; i < items.length; i++) {
    if (items[i].depth <= parentDepth) break;
    count++;
  }
  return count;
}

function TreeRowContent({
  item,
  indent,
  rowHeight,
  isCollapsed,
  onCollapse,
  isOverlay,
  draggable,
  handleProps,
  nodeProps
}: {
  item: ComputedNode;
  indent: number;
  rowHeight: number;
  isCollapsed: boolean;
  onCollapse?: () => void;
  isOverlay?: boolean;
  draggable: boolean;
  handleProps?: React.HTMLAttributes<HTMLButtonElement> & Record<string, any>;
  nodeProps: GeneratedNodeProps;
}) {
  const lineCenterX = Math.floor(indent / 2);

  return (
    <>
      {!isOverlay && (
        <>
          <span
            style={{
              position: "absolute",
              left: lineCenterX,
              top: 0,
              bottom: item.isLast ? "50%" : 0,
              width: "1px",
              background: "var(--chakra-colors-gray-300)",
              zIndex: 1,
              pointerEvents: "none"
            }}
          />
          {item.depth > 0 && (
            <>
              <span
                style={{
                  position: "absolute",
                  left: (item.depth - 1) * indent + lineCenterX,
                  top: 0,
                  bottom: !item.activeSpines[item.depth - 1] ? "50%" : 0,
                  width: "1px",
                  background: "var(--chakra-colors-gray-300)",
                  zIndex: 1,
                  pointerEvents: "none"
                }}
              />
              {Array.from({ length: Math.max(0, item.depth - 2) }).map((_, idx) => {
                const level = idx + 2;
                return item.activeSpines[level - 1] ? (
                  <span
                    key={`spine-${level}`}
                    style={{
                      position: "absolute",
                      left: (level - 1) * indent + lineCenterX,
                      top: 0,
                      bottom: 0,
                      width: "1px",
                      background: "var(--chakra-colors-gray-300)",
                      zIndex: 1,
                      pointerEvents: "none"
                    }}
                  />
                ) : null;
              })}
            </>
          )}
          <span
            style={{
              position: "absolute",
              left: item.depth === 0 ? lineCenterX : (item.depth - 1) * indent + lineCenterX,
              top: "50%",
              width: item.depth === 0 ? Math.floor(indent / 2) : indent + Math.floor(indent / 2),
              height: "1px",
              background: "var(--chakra-colors-gray-300)",
              zIndex: 1,
              pointerEvents: "none"
            }}
          />
        </>
      )}

      {item.hasChildren && !isOverlay && (
        <IconButton
          aria-label={isCollapsed ? "Expand" : "Collapse"}
          onClick={(e) => {
            e.stopPropagation();
            onCollapse?.();
          }}
          size="xs"
          variant="plain"
          position="absolute"
          left={`${item.depth * indent + Math.max(0, lineCenterX - 10)}px`}
          top="50%"
          transform="translateY(-50%)"
          zIndex={10}
          background="white"
          borderRadius="50%"
          minW="20px"
          h="20px"
          p={0}
          color="gray.600"
        >
          {isCollapsed ? <LuCirclePlus size={16} /> : <LuCircleMinus size={16} />}
        </IconButton>
      )}

      <div
        className="rst__row"
        onClick={nodeProps.onClick}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginLeft: `${item.depth * indent + indent}px`,
          width: `calc(100% - ${item.depth * indent + indent}px)`,
          minHeight: rowHeight - 8,
          backgroundColor: "white",
          border: "1px solid var(--chakra-colors-gray-300)",
          borderRadius: "0.25rem",
          boxSizing: "border-box",
          zIndex: 2,
          position: "relative",
          marginTop: "4px",
          marginBottom: "4px",
          overflow: "hidden",
          cursor: nodeProps.onClick ? "pointer" : "default",
          boxShadow: isOverlay ? "0px 8px 24px rgba(0,0,0,0.15)" : "none",
          ...nodeProps.style
        }}
      >
        <div style={{ display: "flex", alignItems: "center", flex: 1, minWidth: 0 }}>
          {draggable && (
            <button
              type="button"
              className="rst__moveHandle"
              aria-label="Drag to reorder"
              {...(handleProps ?? {})}
              onClick={(e) => e.stopPropagation()}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 32,
                alignSelf: "stretch",
                minHeight: rowHeight - 10,
                backgroundColor: "var(--chakra-colors-gray-100)",
                border: "none",
                borderRight: "1px solid var(--chakra-colors-gray-300)",
                cursor: isOverlay ? "grabbing" : "grab",
                touchAction: "none",
                padding: 0,
                flexShrink: 0
              }}
            >
              <svg width="14" height="10" viewBox="0 0 14 10" fill="currentColor">
                <rect width="14" height="1.5" />
                <rect y="4" width="14" height="1.5" />
                <rect y="8" width="14" height="1.5" />
              </svg>
            </button>
          )}
          <div
            className="rst__rowLabel"
            style={{
              padding: "0.35rem 0.65rem",
              fontSize: "0.9rem",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              flex: 1
            }}
          >
            <span className="rst__rowTitle">
              {nodeProps.title ?? item.node.title ?? item.node.name}
            </span>
          </div>
        </div>
        {nodeProps.buttons && nodeProps.buttons.length > 0 && (
          <div
            className="rst__rowToolbar"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.25rem",
              paddingRight: "0.4rem"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {nodeProps.buttons.map((btn, idx) => (
              <React.Fragment key={idx}>{btn}</React.Fragment>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function DropIndicatorLine({ depth, indent }: { depth: number; indent: number }) {
  return (
    <div style={{ position: "relative", height: 0 }}>
      <div
        style={{
          position: "absolute",
          left: depth * indent + indent,
          right: 8,
          top: -2,
          height: 3,
          borderRadius: 2,
          background: "#3182ce",
          zIndex: 20
        }}
      />
    </div>
  );
}

function SortableTreeItemRow({
  item,
  indent,
  rowHeight,
  draggable,
  collapsedMap,
  onCollapse,
  nodeProps
}: {
  item: ComputedNode;
  indent: number;
  rowHeight: number;
  draggable: boolean;
  collapsedMap: Record<string, boolean>;
  onCollapse: () => void;
  nodeProps: GeneratedNodeProps;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.key,
    disabled: !draggable
  });
  const isCollapsed = Boolean(collapsedMap[item.key]);

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.3 : 1,
        width: "100%",
        position: "relative",
        display: "flex",
        alignItems: "center"
      }}
    >
      <TreeRowContent
        item={item}
        indent={indent}
        rowHeight={rowHeight}
        isCollapsed={isCollapsed}
        onCollapse={onCollapse}
        draggable={draggable}
        handleProps={{ ...attributes, ...listeners }}
        nodeProps={nodeProps}
      />
    </div>
  );
}

export default function SortableTree({
  treeData = [],
  onChange,
  canDrag = true,
  maxDepth = 5,
  scaffoldBlockPxWidth = 32,
  rowHeight = 52,
  getNodeKey,
  generateNodeProps
}: SortableTreeProps) {
  const resolveKey = useMemo(
    () =>
      getNodeKey ?? (({ node, treeIndex }: any) => defaultGetNodeKey(node, String(treeIndex ?? 0))),
    [getNodeKey]
  );

  const [items, setItems] = useState<FlatNode[]>(() => flattenTree(treeData, resolveKey));
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [currentOffset, setCurrentOffset] = useState<number>(0);
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    flattenTree(treeData, resolveKey).forEach((item) => {
      if (item.node.expanded === false) {
        initial[item.key] = true;
      }
    });
    return initial;
  });

  useEffect(() => {
    setItems(flattenTree(treeData, resolveKey));
  }, [treeData, resolveKey]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const activeIndex = activeId ? items.findIndex((i) => i.key === activeId) : -1;
  const activeChildrenCount = activeIndex >= 0 ? getChildCount(items, activeIndex) : 0;

  const itemsWithoutChildren = useMemo(() => {
    if (activeIndex === -1) return items;
    return [
      ...items.slice(0, activeIndex + 1),
      ...items.slice(activeIndex + 1 + activeChildrenCount)
    ];
  }, [items, activeIndex, activeChildrenCount]);

  const projectedDepth = useMemo(() => {
    if (!activeId || !overId) return null;
    const overItemIndex = itemsWithoutChildren.findIndex(({ key }) => key === overId);
    const activeItemIndex = itemsWithoutChildren.findIndex(({ key }) => key === activeId);
    if (overItemIndex === -1 || activeItemIndex === -1) return null;

    const newItems = arrayMove(itemsWithoutChildren, activeItemIndex, overItemIndex);
    const previousItem = newItems[overItemIndex - 1];
    const nextItem = newItems[overItemIndex + 1];

    const dragDepth = Math.round(currentOffset / scaffoldBlockPxWidth);
    const calculatedDepth = itemsWithoutChildren[activeItemIndex].depth + dragDepth;

    const maxAllowed = Math.min(maxDepth - 1, previousItem ? previousItem.depth + 1 : 0);
    const minAllowed = nextItem ? nextItem.depth : 0;

    if (calculatedDepth >= maxAllowed) return maxAllowed;
    if (calculatedDepth < minAllowed) return minAllowed;
    return calculatedDepth;
  }, [itemsWithoutChildren, activeId, overId, currentOffset, scaffoldBlockPxWidth, maxDepth]);

  const displayItems = useMemo(() => {
    if (!activeId || projectedDepth === null) return itemsWithoutChildren;
    return itemsWithoutChildren.map((item) =>
      item.key === activeId ? { ...item, depth: projectedDepth } : item
    );
  }, [itemsWithoutChildren, activeId, projectedDepth]);

  const computedItems = useMemo(() => {
    let hiddenCutoff: number | null = null;
    return displayItems.map((item, i) => {
      let isLast = true;
      for (let j = i + 1; j < displayItems.length; j++) {
        if (displayItems[j].depth < item.depth) break;
        if (displayItems[j].depth === item.depth) {
          isLast = false;
          break;
        }
      }

      const activeSpines = Array.from({ length: item.depth }).map((_, level) => {
        for (let j = i + 1; j < displayItems.length; j++) {
          if (displayItems[j].depth < level + 1) break;
          if (displayItems[j].depth === level + 1) return true;
        }
        return false;
      });

      if (hiddenCutoff !== null && item.depth >= hiddenCutoff) {
        return { ...item, isLast, activeSpines, hidden: true } as ComputedNode;
      }
      hiddenCutoff = null;
      if (collapsedMap[item.key]) hiddenCutoff = item.depth + 1;

      return { ...item, isLast, activeSpines, hidden: false } as ComputedNode;
    });
  }, [displayItems, collapsedMap]);

  const activeOverlayItem = useMemo<ComputedNode | null>(() => {
    if (!activeId || activeIndex === -1) return null;
    return { ...items[activeIndex], isLast: false, activeSpines: [], hidden: false };
  }, [activeId, items, activeIndex]);

  const isNodeDraggable = (node: SortableTreeNode) =>
    typeof canDrag === "function" ? canDrag({ node }) : Boolean(canDrag);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    setOverId(null);
    setCurrentOffset(0);

    if (active.id && over?.id && projectedDepth !== null) {
      const overIndex = itemsWithoutChildren.findIndex((i) => i.key === over.id);
      const activeIdxInNew = itemsWithoutChildren.findIndex((i) => i.key === active.id);
      if (overIndex === -1 || activeIdxInNew === -1) return;

      const reordered = arrayMove(itemsWithoutChildren, activeIdxInNew, overIndex);
      const finalActiveIndex = reordered.findIndex((i) => i.key === active.id);
      const depthDiff = projectedDepth - items[activeIndex].depth;

      reordered[finalActiveIndex] = { ...reordered[finalActiveIndex], depth: projectedDepth };

      const movedChildren = items
        .slice(activeIndex + 1, activeIndex + 1 + activeChildrenCount)
        .map((child) => ({
          ...child,
          depth: Math.min(maxDepth - 1, Math.max(0, child.depth + depthDiff))
        }));

      reordered.splice(finalActiveIndex + 1, 0, ...movedChildren);
      onChange(unflattenTree(reordered));
    }
  };

  const visibleItems = computedItems.filter((i) => !i.hidden);

  return (
    <div style={{ paddingBottom: "1rem", userSelect: "none" }}>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={(e) => setActiveId(String(e.active.id))}
        onDragMove={(e) => {
          setCurrentOffset(e.delta.x);
          setOverId(e.over?.id ? String(e.over.id) : null);
        }}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={visibleItems.map((i) => i.key)}
          strategy={verticalListSortingStrategy}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            {visibleItems.map((item, index) => {
              const visibleActiveIndex = visibleItems.findIndex((i) => i.key === activeId);
              const isOverThisRow = Boolean(
                activeId && overId === item.key && activeId !== item.key
              );
              const showIndicatorAbove = isOverThisRow && index < visibleActiveIndex;
              const showIndicatorBelow = isOverThisRow && index > visibleActiveIndex;
              const indicatorDepth = projectedDepth ?? item.depth;
              const nodeProps = generateNodeProps ? generateNodeProps({ node: item.node }) : {};

              return (
                <React.Fragment key={item.key}>
                  {showIndicatorAbove && (
                    <DropIndicatorLine depth={indicatorDepth} indent={scaffoldBlockPxWidth} />
                  )}
                  <SortableTreeItemRow
                    item={item}
                    indent={scaffoldBlockPxWidth}
                    rowHeight={rowHeight}
                    draggable={isNodeDraggable(item.node)}
                    collapsedMap={collapsedMap}
                    onCollapse={() =>
                      setCollapsedMap((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                    }
                    nodeProps={nodeProps}
                  />
                  {showIndicatorBelow && (
                    <DropIndicatorLine depth={indicatorDepth} indent={scaffoldBlockPxWidth} />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </SortableContext>

        <DragOverlay
          dropAnimation={{
            sideEffects: defaultDropAnimationSideEffects({
              styles: { active: { opacity: "0.4" } }
            })
          }}
        >
          {activeId && activeOverlayItem ? (
            <div style={{ position: "relative" }}>
              <TreeRowContent
                item={activeOverlayItem}
                indent={scaffoldBlockPxWidth}
                rowHeight={rowHeight}
                isCollapsed={false}
                isOverlay
                draggable={true}
                nodeProps={
                  generateNodeProps ? generateNodeProps({ node: activeOverlayItem.node }) : {}
                }
              />
              {activeChildrenCount > 0 && (
                <div
                  style={{
                    position: "absolute",
                    top: 6,
                    right: 8,
                    background: "#1d2939",
                    color: "white",
                    fontSize: "11px",
                    fontWeight: 700,
                    lineHeight: 1,
                    padding: "3px 6px",
                    borderRadius: 10,
                    zIndex: 30
                  }}
                >
                  +{activeChildrenCount}
                </div>
              )}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
