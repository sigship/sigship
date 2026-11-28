export function Bio({ bio }: { bio: string }) {
  return (
    <section>
      <style>{'.bio { color: #333 }'}</style>
      <div className="bio" dangerouslySetInnerHTML={{ __html: bio }} />
    </section>
  );
}
