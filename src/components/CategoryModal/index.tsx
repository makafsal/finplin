import {
  Button,
  ComposedModal,
  ContentSwitcher,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Switch,
  TextInput,
  Toggle
} from "@carbon/react";
import { useEffect, useState } from "react";
import { CategoryKind, CategoryModalProps } from "../../types";

export const CategoryModal = ({
  open,
  onAdd,
  onCancel,
  onUpdate,
  category
}: CategoryModalProps) => {
  const [categoryName, setCategoryName] = useState<string>(category?.name || "");
  const [kind, setKind] = useState<CategoryKind>(category?.kind ?? "essential");
  const [isFixed, setIsFixed] = useState<boolean>(Boolean(category?.isFixed));

  useEffect(() => {
    setCategoryName(category?.name?.trim() ?? "");
    setKind(category?.kind ?? "essential");
    setIsFixed(Boolean(category?.isFixed));
  }, [open, category]);

  const onSubmit = () => {
    const trimmed = categoryName.trim();
    if (!trimmed) return;
    if (category?.id) {
      onUpdate?.({
        id: category.id,
        name: trimmed,
        kind,
        isFixed
      });
    } else {
      onAdd?.({
        name: trimmed,
        kind,
        isFixed
      });
    }
    setCategoryName("");
  };

  return (
    <ComposedModal open={open} onClose={() => onCancel?.()} size="sm">
      <ModalHeader
        buttonOnClick={() => onCancel?.()}
        title={category?.id ? "Edit category" : "Add a category"}
      />
      <ModalBody>
        <TextInput
          data-modal-primary-focus
          id="text-category-name"
          labelText="Name"
          placeholder="e.g. Household"
          value={categoryName}
          onChange={(ev) => setCategoryName(ev.target.value)}
        />

        <div className="mt-4">
          <div className="stat-mini__label mb-2">Type (for 50/30/20 stats)</div>
          <ContentSwitcher
            size="sm"
            selectedIndex={kind === "essential" ? 0 : 1}
            onChange={({ name }) =>
              setKind(name === "discretionary" ? "discretionary" : "essential")
            }
          >
            <Switch name="essential" text="Need" />
            <Switch name="discretionary" text="Want" />
          </ContentSwitcher>
        </div>

        <div className="mt-4">
          <Toggle
            id="category-fixed-toggle"
            size="sm"
            labelText="Fixed bill (exclude from Daily Limit)"
            labelA="Variable"
            labelB="Fixed"
            toggled={isFixed}
            onToggle={(checked) => setIsFixed(checked)}
          />
        </div>
      </ModalBody>
      <ModalFooter>
        <Button kind="secondary" onClick={() => onCancel?.()}>
          Cancel
        </Button>
        <Button
          kind="primary"
          onClick={onSubmit}
          disabled={!categoryName.trim().length}
        >
          {category?.id ? "Update" : "Add"}
        </Button>
      </ModalFooter>
    </ComposedModal>
  );
};
