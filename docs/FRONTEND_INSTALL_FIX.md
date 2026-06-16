# Frontend Installation Guide

## Quick Fix for npm Dependencies

The React Native frontend has version conflicts with modern npm. Here are proven solutions:

---

## ✅ OPTION 1: Use `npm ci --force` (Fastest)

```bash
cd frontend

# Clean everything
rm -r node_modules package-lock.json

# Install with force flag
npm ci --force --legacy-peer-deps
```

**Pros**: Works on most systems, respects exact versions  
**Cons**: Downloads from npm registry (slower)  
**Time**: 3-5 minutes

---

## ✅ OPTION 2: Use Yarn (Most Reliable)

Yarn's dependency resolution is better for React Native projects:

```bash
cd frontend

# Install yarn if you don't have it
npm install -g yarn

# Clean
rm -r node_modules yarn.lock 2>/dev/null

# Install with yarn
yarn install
```

**Pros**: Better conflict resolution, faster, caches better  
**Cons**: Need to install yarn globally  
**Time**: 2-4 minutes

---

## ✅ OPTION 3: Use pnpm (Modern Approach)

```bash
cd frontend

# Install pnpm
npm install -g pnpm

# Clean
rm -r node_modules pnpm-lock.yaml 2>/dev/null

# Install
pnpm install
```

**Pros**: Fastest, best disk usage, modern tooling  
**Cons**: Need to install pnpm  
**Time**: 1-2 minutes

---

## 🔧 OPTION 4: Update React Native Version

If you want more up-to-date dependencies:

```bash
cd frontend

# Update to latest stable
npm install react-native@latest

# Then install
npm install --legacy-peer-deps
```

**Pros**: Gets modern dependencies, better support  
**Cons**: May need code updates  
**Time**: 5-10 minutes + testing

---

## ⚡ OPTION 5: Skip Types Temporarily (Dev Only)

If you just want to code without strict types:

```bash
cd frontend

# Install without type checking
npm install --no-save --no-package-lock

# Or install production only
npm install --omit=dev --legacy-peer-deps
```

**Pros**: Skip problematic dev dependencies  
**Cons**: No type checking/linting  
**Time**: 2-3 minutes

---

## 🎯 RECOMMENDED: Use Option 2 (Yarn)

Yarn handles React Native dependencies best:

```bash
# 1. Install yarn globally
npm install -g yarn@latest

# 2. Go to frontend
cd "C:\Users\Akula\Downloads\KB_prescription model\frontend"

# 3. Clean up
rm -r node_modules
rm yarn.lock

# 4. Install
yarn install

# 5. Verify
yarn --version
```

---

## ✅ Verify Installation Success

```bash
# Check if modules installed
ls -la node_modules | grep react

# Should see folders like:
# react
# react-native
# @react-navigation
# zustand

# Test TypeScript
npm run type-check

# Should complete without errors
```

---

## 🚨 If Installation Still Fails

### Clear npm/yarn cache completely:
```bash
npm cache clean --force
yarn cache clean
```

### Try alternative registry:
```bash
npm install --registry https://registry.npmjs.org --legacy-peer-deps
```

### Use exact versions (force pin):
```bash
npm install --save-exact --legacy-peer-deps
```

### Last resort - install core packages only:
```bash
npm install react react-native zustand axios typescript --legacy-peer-deps
```

---

## 📱 After Installation

Once `npm install` completes successfully:

```bash
# Type check
npm run type-check

# Lint
npm run lint

# Build for Expo (if using Expo)
npm run start

# Or build for native
npm run build:ios
npm run build:android
```

---

## 💡 Why These Issues?

React Native 0.71 uses outdated dev dependencies that no longer exist on npm. This is why:
- `resolve@1.22.12` is not available
- `@react-native/metro-config@0.71.x` is gone
- Build tools have different versions

**Solution**: Use a dependency resolver that's more lenient (Yarn/pnpm) or force npm to proceed despite conflicts.

---

## ✅ CONFIRMATION

Once you see this in terminal:
```
> npm install
up to date
```

Or:
```
✨ Done in X.XXs.
```

Your frontend is ready! No import errors in your IDE.

---

## 🎓 Quick Test

Create a test file to verify:

```bash
# From frontend/ directory
npm run type-check

# Should output:
# Version X.X.X
# ✨ Done
```

No errors = ✅ Ready!

---

**Questions?** Check the DEBUG_REPORT.md for more details.
