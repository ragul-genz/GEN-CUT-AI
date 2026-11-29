interface EditorShellProps {
  projectId: string;
  children: React.ReactNode;
}

/**
 * Full-bleed dark studio NLE workspace shell.
 * Top toolbar, panels, and multi-track timeline are unified inside TimelineWorkspace.
 */
export function EditorShell({ children }: EditorShellProps) {
  return (
    <div
      className="flex min-h-screen flex-col lg:h-screen lg:overflow-hidden"
      style={{
        backgroundColor: "var(--studio-bg)",
        color: "var(--studio-foreground)",
      }}
    >
      <main className="flex flex-1 flex-col overflow-hidden">{children}</main>
    </div>
  );
}
