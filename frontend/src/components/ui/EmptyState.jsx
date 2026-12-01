/**
 * Shown instead of an empty list. Say what will appear here, and offer the next step if there is one.
 *   <EmptyState icon={<IconBell />} title="No notifications yet" action={<Button>Do this</Button>}>Text</EmptyState>
 */
export default function EmptyState({ icon = null, title, children = null, action = null }) {
  return (
    <div className="empty-state">
      {icon}
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}
