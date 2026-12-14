// state.js - Centralized state management
const PREFS_KEY = 'xclusive.prefs';

export const state = {
  // Core data
  allVideos: [],
  originalVideos: [],
  allFilesWithPaths: [],
  webToFsPathMap: {}, // NEW: Map web paths to filesystem paths
  audioThumbs: {},
  auditStatusMap: {},
  favoritesMap: {}, // NEW: Track favorited files
  
  // Configuration
  muted: false,
  totalCells: 0,
  selectedColumns: 0,
  webRoot: '',
  rootDirAbs: '',
  currentPath: '',
  permissions: [], // Permissions from role (e.g. 'delete', 'audit')
  
  // Sort configuration (set from server-side)
  sortField: 'modified',
  sortDirection: 'desc',
  
  // Seek configuration (CTRL+SCROLL seek amount in seconds)
  seekStepSeconds: 5,
  gridPlaybackRate: 1,
  
  // UI state
  startIndex: 0,
  lastFullscreen: { file: null, time: 0 },
  fullscreenMode: 'tile',
  currentSearch: '',
  coverEnabled: true,
  unauditedFilter: false,
  favoritesFilter: false, // NEW: Track favorites filter state
  optimizationFilter: false, // NEW: Track optimization filter state
  
  // Audit context tracking to prevent race conditions
  currentAuditContext: null,
  
  // File metadata cache
  fileMetadataMap: {},
  
  // Optimization status cache
  optimizationStatusMap: {},
  
  // Unsupported video codecs (these don't play in browsers)
  unsupportedCodecs: ['vc1', 'wmv3', 'flv1', 'wmv2', 'mpeg4', 'wmv1', 'mpeg1video'],
  
  // Initialize state from bootstrap data
  init(config) {
    this.allVideos = [...config.allVideos];
    this.originalVideos = config.allVideos;
    this._originalVideosCopied = false;
    this.allFilesWithPaths = config.allFilesWithPaths;
    
    // Create web-to-filesystem path mapping
    this.webToFsPathMap = {};
    config.allVideos.forEach((webPath, index) => {
      this.webToFsPathMap[webPath] = config.allFilesWithPaths[index];
    });
    
    this.audioThumbs = config.audioThumbs;
    this.auditStatusMap = config.auditStatusMap;
    this.favoritesMap = config.favoritesMap || {};
    this.optimizationStatusMap = config.optimizationStatusMap || {};
    this.optimizedCount = config.optimizedCount || 0;
    this.unoptimizedCount = config.unoptimizedCount || 0;
    this.muted = config.muted;
    this.totalCells = config.totalCells;
    this.selectedColumns = config.selectedColumns;
    this.webRoot = config.webRoot;
    this.rootDirAbs = config.rootDirAbs;
    this.currentPath = config.currentPath;
    this.permissions = config.permissions || [];
    
    // Sort configuration
    if (config.sort) {
      this.sortField = config.sort.field || 'modified';
      this.sortDirection = config.sort.direction || 'desc';
    }
  },
  
  // Helper methods
  isFileVisible(file) {
    const end = Math.min(this.startIndex + this.totalCells, this.allVideos.length);
    for (let i = this.startIndex; i < end; i++) {
      if (this.allVideos[i] === file) return true;
    }
    return false;
  },
  
  getVisibleFiles() {
    return this.allVideos.slice(
      this.startIndex, 
      Math.min(this.startIndex + this.totalCells, this.allVideos.length)
    );
  },
  
  isFileAudited(file) {
    // Use the audit status map - file is the web path
    return this.auditStatusMap[file] === true;
  },
  
  // Favorites methods (database-backed)
  async toggleFavorite(file) {
    const fsPath = this.webToFsPathMap[file];
    
    if (!fsPath) {
      console.error('Could not find filesystem path for:', file);
      return null;
    }
    
    try {
      const response = await fetch('api.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'favorite',
          mode: 'toggle',
          file: fsPath
        })
      });
      
      const data = await response.json();
      
      if (data.error) {
        console.error('Toggle favorite error:', data.error);
        return null;
      }
      
      // Update local state
      this.favoritesMap[file] = data.favorited;
      
      return data.favorited;
    } catch (err) {
      console.error('Failed to toggle favorite:', err);
      return null;
    }
  },
  
  isFavorited(file) {
    return this.favoritesMap[file] === true;
  },
  
  getFavoriteFiles() {
    return this.originalVideos.filter(file => this.isFavorited(file));
  },
  
  getFavoritesCount() {
    let count = 0;
    const files = this.originalVideos;
    const len = files.length;
    for (let i = 0; i < len; i++) {
      if (this.favoritesMap[files[i]]) count++;
    }
    return count;
  },
  
  // Delete a video from all state structures
  deleteVideo(file) {
    let removed = false;
    
    // Remove from arrays
    const allIdx = this.allVideos.indexOf(file);
    if (allIdx !== -1) {
      this.allVideos.splice(allIdx, 1);
      removed = true;
    }
    
    // Lazy-copy originalVideos before first mutation
    if (!this._originalVideosCopied) {
      this.originalVideos = [...this.originalVideos];
      this._originalVideosCopied = true;
    }
    
    const origIdx = this.originalVideos.indexOf(file);
    if (origIdx !== -1) {
      this.originalVideos.splice(origIdx, 1);
    }
    
    // Remove from all maps
    delete this.auditStatusMap[file];
    delete this.webToFsPathMap[file];
    delete this.favoritesMap[file];
    
    return removed;
  },
  
  // Unified filter method for all filter types
  setFilter(type, options = {}) {
    const { searchTerm, filterFn } = options;
    
    switch (type) {
      case 'unaudited':
        this.unauditedFilter = !this.unauditedFilter;
        this.favoritesFilter = false;
        this.currentSearch = '';
        
        if (this.unauditedFilter) {
          this.allVideos = this.originalVideos.filter(file => !this.isFileAudited(file));
        } else {
          this.allVideos = [...this.originalVideos];
        }
        break;
        
      case 'favorites':
        this.favoritesFilter = !this.favoritesFilter;
        this.unauditedFilter = false;
        this.currentSearch = '';
        
        if (this.favoritesFilter) {
          this.allVideos = this.getFavoriteFiles();
        } else {
          this.allVideos = [...this.originalVideos];
        }
        break;
        
      case 'search':
        this.currentSearch = searchTerm || '';
        this.unauditedFilter = false;
        
        if (filterFn && this.currentSearch) {
          this.allVideos = this.originalVideos.filter(filterFn);
        } else {
          this.allVideos = [...this.originalVideos];
        }
        break;
        
      case 'optimization':
        this.optimizationFilter = !this.optimizationFilter;
        this.unauditedFilter = false;
        this.favoritesFilter = false;
        this.currentSearch = '';
        
        if (this.optimizationFilter) {
          this.allVideos = this.originalVideos.filter(file => {
            const status = this.getOptimizationStatus(file);
            return status && !status.isOptimized;
          });
        } else {
          this.allVideos = [...this.originalVideos];
        }
        break;
        
      case null:
      case 'clear':
        // Clear all filters
        this.unauditedFilter = false;
        this.favoritesFilter = false;
        this.optimizationFilter = false;
        this.currentSearch = '';
        this.allVideos = [...this.originalVideos];
        break;
    }
    
    this.startIndex = 0;
    this.persistPrefs();
    return this.allVideos.length;
  },

  // Apply stored view preferences (localStorage always wins over server/URL defaults)
  applyPrefs() {
    let prefs = {};
    try {
      prefs = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {};
    } catch (e) {
      prefs = {};
    }

    if (typeof prefs.muted === 'boolean') {
      this.muted = prefs.muted;
    }

    // Reset filters, then apply the single stored one (filters are mutually exclusive)
    this.unauditedFilter = false;
    this.favoritesFilter = false;
    this.optimizationFilter = false;
    this.allVideos = [...this.originalVideos];

    if (prefs.unaudited) {
      this.setFilter('unaudited');
    } else if (prefs.favorites) {
      this.setFilter('favorites');
    } else if (prefs.optimization) {
      this.setFilter('optimization');
    }
  },

  // Persist view preferences
  persistPrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({
        muted: this.muted,
        unaudited: this.unauditedFilter,
        favorites: this.favoritesFilter,
        optimization: this.optimizationFilter
      }));
    } catch (e) {
      // Ignore storage failures (private mode, quota, etc.)
    }
  },
  
  // Audit context tracking methods to prevent race conditions
  // when navigating during pending audits
  startAuditContext() {
    this.currentAuditContext = {
      startIndex: this.startIndex,
      allVideosSnapshot: [...this.allVideos],
      currentPath: this.currentPath,
      timestamp: Date.now()
    };
    return this.currentAuditContext;
  },
  
  isValidAuditContext(context) {
    if (!context) return false;
    
    // Check if we're still in the same view (same path and same visible files)
    const samePath = this.currentPath === context.currentPath;
    const sameStartIndex = this.startIndex === context.startIndex;
    const sameVisibleFiles = this.allVideos.length === context.allVideosSnapshot.length &&
      this.allVideos.every((file, idx) => file === context.allVideosSnapshot[idx]);
    
    return samePath && sameStartIndex && sameVisibleFiles;
  },
  
  clearAuditContext() {
    this.currentAuditContext = null;
  },
  
  // Store metadata for a file
  setFileMetadata(file, metadata) {
    this.fileMetadataMap[file] = metadata;
  },
  
  // Get metadata for a file
  getFileMetadata(file) {
    return this.fileMetadataMap[file] || null;
  },
  
  // Check if a file has an unsupported codec or no metadata
  // Only applies to video files - text/audio files have different handling
  hasUnsupportedCodec(file) {
    const ext = file.split('.').pop().toLowerCase();
    const isVideoFile = ['mp4', 'webm', 'mkv', 'mov', 'm4v', '3gp', 'flv', 'wmv', 'avi', 'mpg', 'mpeg'].includes(ext);

    // Only check video files
    if (!isVideoFile) {
      return false;
    }

    const meta = this.fileMetadataMap[file];

    // No metadata = assume playable (metadata will be fetched when needed)
    if (!meta || Object.keys(meta).length === 0) {
      return false;
    }

    // No video codec info = unplayable (not a valid video)
    if (!meta.video || !meta.video.codec) {
      return true;
    }

    // Check for unsupported container formats (FLV containers can't play in browsers even with H264)
    if (meta.container && meta.container.includes('flv')) {
      return true;
    }

    // Check if codec is unsupported
    return this.unsupportedCodecs.includes(meta.video.codec.toLowerCase());
  },

  // Store optimization status for a file
  setOptimizationStatus(file, status) {
    this.optimizationStatusMap[file] = status;
  },

  // Get optimization status for a file
  getOptimizationStatus(file) {
    // First check cached optimization status
    if (this.optimizationStatusMap[file]) {
      return this.optimizationStatusMap[file];
    }
    
    // Otherwise check metadata
    const meta = this.fileMetadataMap[file];
    if (meta && meta.optimizationStatus) {
      return meta.optimizationStatus;
    }
    
    return null;
  },

  // Check if a file is streaming optimized
  isOptimized(file) {
    const status = this.getOptimizationStatus(file);
    return status ? status.isOptimized : true; // Default to true if unknown
  },

  // Get count of optimized vs unoptimized files (uses server-cached counts)
  getOptimizationStats() {
    return {
      optimized: this.optimizedCount,
      unoptimized: this.unoptimizedCount,
      total: this.originalVideos.length,
    };
  }
};