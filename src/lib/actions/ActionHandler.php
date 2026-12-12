<?php

abstract class ActionHandler
{
    protected array $data;
    protected string $root;
    protected MetadataDatabase $metaDb;

    public function __construct(array $data, string $root, MetadataDatabase $metaDb)
    {
        $this->data = $data;
        $this->root = $root;
        $this->metaDb = $metaDb;
    }

    abstract public function handle(): void;

    protected function json(mixed $data, int $code = 200): void
    {
        http_response_code($code);
        echo json_encode($data);
        exit;
    }

    protected function error(string $message, int $code = 400): void
    {
        http_response_code($code);
        echo json_encode(['error' => $message]);
        exit;
    }

    /**
     * Whether a client-supplied filesystem path is confined to the media root.
     * Existing paths are checked after resolving symlinks and "..". A path that does not
     * exist (e.g. just deleted) is accepted only if it is lexically inside the root with no
     * ".." segments; callers must not run anything on such a path.
     * Only used to validate: callers keep using the original string.
     */
    protected function isConfinedPath(string $path): bool
    {
        if ($path === '' || str_contains($path, "\0")) {
            return false;
        }
        $real = realpath($path);
        if ($real !== false) {
            return $real !== $this->root && Utils::isWithinRoot($real, $this->root);
        }
        return str_starts_with($path, $this->root . '/')
            && !preg_match('#(^|/)\.\.(/|$)#', $path);
    }

    protected function getFiles(): array
    {
        $files = $this->data['files'] ?? $this->data['file'] ?? [];
        if (!is_array($files)) {
            $files = $files ? [$files] : [];
        }
        return Utils::decodeBase64Paths($files);
    }
}
