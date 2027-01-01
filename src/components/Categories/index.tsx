import {
  Button,
  Content,
  IconButton,
  InlineNotification,
  Search
} from "@carbon/react";
import { Add, Edit, TrashCan } from "@carbon/react/icons";
import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { db } from "../../db";
import { Category } from "../../types";
import { CategoryModal } from "../CategoryModal";

export const Categories = () => {
  const [open, setOpen] = useState(false);
  const [editableCategory, setEditableCategory] = useState<Category>();
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState<{
    kind: "error" | "success" | "warning";
    title: string;
    subtitle?: string;
  } | null>(null);

  const categories = useLiveQuery(() => db.categories.toArray(), []) ?? [];
  const budgets = useLiveQuery(() => db.budgets.toArray(), []) ?? [];

  const usageByCategory = useMemo(() => {
    const map = new Map<number, number>();
    for (const b of budgets) {
      if (b.categoryId !== undefined) {
        map.set(b.categoryId, (map.get(b.categoryId) ?? 0) + 1);
      }
    }
    return map;
  }, [budgets]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return [...categories]
      .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""))
      .filter((c) => !term || (c.name ?? "").toLowerCase().includes(term));
  }, [categories, search]);

  const editCategory = (editItem: Category) => {
    setEditableCategory(editItem);
    setOpen(true);
  };

  const closeModal = () => {
    setEditableCategory(undefined);
    setOpen(false);
  };

  const deleteCategory = async (category: Category) => {
    const used = usageByCategory.get(category.id) ?? 0;

    if (used > 0) {
      setNotice({
        kind: "warning",
        title: `Cannot delete "${category.name}"`,
        subtitle: `Used in ${used} month(s). Remove those budgets first.`
      });
      return;
    }

    if (!window.confirm(`Delete "${category.name}"?`)) return;

    await db.categories.delete(category.id);
    setNotice({ kind: "success", title: `Deleted "${category.name}"` });
  };

  const isDuplicateName = (name: string, excludeId?: number) => {
    const normalized = name.trim().toLowerCase();
    return categories.some(
      (c) =>
        c.id !== excludeId && (c.name ?? "").trim().toLowerCase() === normalized
    );
  };

  const addCategory = async (payload: Omit<Category, "id">) => {
    const trimmed = (payload.name ?? "").trim();
    if (!trimmed) return;
    if (isDuplicateName(trimmed)) {
      setNotice({ kind: "error", title: `"${trimmed}" already exists.` });
      closeModal();
      return;
    }
    await db.categories.add({
      name: trimmed,
      kind: payload.kind ?? "essential",
      isFixed: Boolean(payload.isFixed)
    });
    setNotice({ kind: "success", title: `Added "${trimmed}"` });
    closeModal();
  };

  const updateCategory = async (category: Category) => {
    const trimmed = (category.name ?? "").trim();
    if (!trimmed) return;
    if (isDuplicateName(trimmed, category.id)) {
      setNotice({ kind: "error", title: `"${trimmed}" already exists.` });
      closeModal();
      return;
    }
    await db.categories.update(category.id, {
      name: trimmed,
      kind: category.kind ?? "essential",
      isFixed: Boolean(category.isFixed)
    });
    setNotice({ kind: "success", title: `Updated "${trimmed}"` });
    closeModal();
  };

  return (
    <>
      <CategoryModal
        open={open}
        onCancel={closeModal}
        onAdd={addCategory}
        category={editableCategory}
        onUpdate={updateCategory}
      />
      <Content>
        <div className="page-top">
          <div>
            <h2 className="page-title">Categories</h2>
            <p className="page-subtitle">{categories.length} total</p>
          </div>
          <Button
            size="sm"
            renderIcon={Add}
            onClick={() => setOpen(true)}
            kind="primary"
          >
            Add
          </Button>
        </div>

        {notice && (
          <div className="mb-3">
            <InlineNotification
              kind={notice.kind}
              title={notice.title}
              subtitle={notice.subtitle}
              lowContrast
              onCloseButtonClick={() => setNotice(null)}
            />
          </div>
        )}

        <Search
          id="category-search"
          size="sm"
          labelText="Search categories"
          placeholder="Search categories..."
          value={search}
          onChange={(ev) => setSearch(ev.target.value)}
        />

        <div className="log-list mt-3">
          {filtered.length === 0 ? (
            <div className="empty-state">
              <p className="page-subtitle">No categories found.</p>
            </div>
          ) : (
            filtered.map((category) => {
              const used = usageByCategory.get(category.id) ?? 0;
              return (
                <div key={category.id} className="alloc-row">
                  <div className="alloc-row__info">
                    <div className="alloc-row__name">{category.name}</div>
                    <div className="alloc-row__spent">
                      {category.kind === "discretionary" ? "Want" : "Need"}
                      {category.isFixed ? " · Fixed" : ""}
                      {" · "}
                      {used} {used === 1 ? "month" : "months"} used
                    </div>
                  </div>
                  <div className="alloc-row__actions">
                    <IconButton
                      label="Edit"
                      kind="ghost"
                      size="sm"
                      onClick={() => editCategory(category)}
                    >
                      <Edit />
                    </IconButton>
                    <IconButton
                      label="Delete"
                      kind="ghost"
                      size="sm"
                      onClick={() => deleteCategory(category)}
                    >
                      <TrashCan />
                    </IconButton>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Content>
    </>
  );
};
