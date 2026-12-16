<?php

require_once __DIR__ . '/ActionHandler.php';
require_once __DIR__ . '/../Utils.php';

/** Immediate subfolders of a folder inside the media root, for the path box's completion list. */
class ListFoldersAction extends ActionHandler
{
    public function handle(): void
    {
        $dir = $this->data['dir'] ?? '';
        if (!is_string($dir) || str_contains($dir, "\0")) {
            $this->json(['folders' => []]);
        }

        $dir = preg_replace('#^/?volumes(/|$)#', '', $dir);
        $real = realpath($this->root . '/' . ltrim($dir, '/'));
        if ($real === false || !is_dir($real) || !Utils::isWithinRoot($real, $this->root)) {
            $this->json(['folders' => []]);
        }

        $this->json(['folders' => $this->metaDb->getSubfoldersByFolder($real)]);
    }
}
