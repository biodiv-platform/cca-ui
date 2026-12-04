import {
  closestCenter,
  DndContext,
  DragEndEvent,
  PointerSensor,
  useSensor,
  useSensors
} from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import React from "react";

import GalleryItemRow from "./gallery-items-row";

const getItemId = (item: any, index: number) => String(item?.id ?? item?.sliderId ?? index);

const GalleryListItems = ({
  galleryList = [],
  removeGalleryItem,
  editGalleryItem,
  onSortEnd
}: any) => {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id && onSortEnd) {
      const oldIndex = galleryList.findIndex((item, i) => getItemId(item, i) === active.id);
      const newIndex = galleryList.findIndex((item, i) => getItemId(item, i) === over.id);
      if (oldIndex !== -1 && newIndex !== -1) {
        onSortEnd({ oldIndex, newIndex });
      }
    }
  };

  const itemIds = galleryList.map((item, i) => getItemId(item, i));

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        <tbody>
          {galleryList.map((item, index) => {
            const id = getItemId(item, index);
            return (
              <GalleryItemRow
                key={id}
                id={id}
                onDelete={() => removeGalleryItem(index)}
                onEdit={() => editGalleryItem(index)}
                itemDetails={item}
              />
            );
          })}
        </tbody>
      </SortableContext>
    </DndContext>
  );
};

export default GalleryListItems;
