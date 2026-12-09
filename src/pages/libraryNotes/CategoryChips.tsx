import styles from './libraryNotes.module.css';
import ui from '@/components/ui.module.css';

/**
 * **All** then each category, as toggle buttons (UI spec F5d.1). A `value` missing from
 * `categories` (its last note was deleted) still shows, pressed, so the filtered empty state
 * reads right.
 */
export function CategoryChips({
  categories,
  value,
  onChange,
}: {
  categories: string[];
  value: string;
  onChange: (category: string) => void;
}) {
  const shown = value && !categories.some((c) => c.toLowerCase() === value.toLowerCase()) ? [...categories, value] : categories;
  return (
    <div className={`${ui.chips} ${styles.categoryChips}`} role="group" aria-label="Categories">
      <button type="button" className={ui.chip} aria-pressed={!value} onClick={() => onChange('')}>
        All
      </button>
      {shown.map((category) => (
        <button
          key={category}
          type="button"
          className={ui.chip}
          aria-pressed={category.toLowerCase() === value.toLowerCase()}
          onClick={() => onChange(category)}
        >
          {category}
        </button>
      ))}
    </div>
  );
}

/** The category on a card (F5d: in place of F5c's subject). */
export function CategoryTag({ category }: { category: string }) {
  return <span className={styles.categoryTag}>{category}</span>;
}
