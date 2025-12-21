# Git Commands Guide

This guide explains basic Git commands and how to use them.

## Table of Contents
- [git init](#git-init)
- [git clone](#git-clone)
- [git status](#git-status)
- [git add](#git-add)
- [git commit](#git-commit)
- [git push](#git-push)
- [git pull](#git-pull)

---

## git init

**Purpose:** Initialize a new Git repository in the current directory.

**Usage:**
```bash
git init
```

**Example:**
```bash
# Create a new project directory
mkdir my-project
cd my-project

# Initialize Git repository
git init

# Output: Initialized empty Git repository in /path/to/my-project/.git/
```

**What it does:**
- Creates a `.git` subdirectory with all necessary Git metadata
- Enables version control for the current directory
- No files are tracked yet - you need to add them explicitly

---

## git clone

**Purpose:** Create a copy of an existing remote repository on your local machine.

**Usage:**
```bash
git clone <repository-url> [destination-folder]
```

**Examples:**
```bash
# Clone a repository from GitHub
git clone https://github.com/username/repository.git

# Clone into a specific folder
git clone https://github.com/username/repository.git my-folder

# Clone with SSH
git clone git@github.com:username/repository.git

# Clone a specific branch
git clone -b branch-name https://github.com/username/repository.git
```

**What it does:**
- Downloads the entire repository history
- Creates a local copy with all branches and commits
- Automatically sets up the remote as 'origin'
- Checks out the default branch

---

## git status

**Purpose:** Show the current state of your working directory and staging area.

**Usage:**
```bash
git status
```

**Example:**
```bash
git status

# Output example:
# On branch main
# Your branch is up to date with 'origin/main'.
#
# Changes not staged for commit:
#   modified:   README.md
#
# Untracked files:
#   new-file.txt
#
# no changes added to commit
```

**What it shows:**
- Current branch name
- Files that have been modified
- Files staged for commit
- Untracked files (new files not yet added to Git)
- Whether your branch is ahead/behind the remote

---

## git add

**Purpose:** Add file changes to the staging area (preparing them for commit).

**Usage:**
```bash
git add <file-or-directory>
```

**Examples:**
```bash
# Add a single file
git add README.md

# Add multiple files
git add file1.txt file2.txt file3.txt

# Add all files in current directory
git add .

# Add all files in the repository
git add -A

# Add all files with a specific extension
git add *.js

# Add files interactively (choose what to stage)
git add -p
```

**What it does:**
- Stages changes for the next commit
- Does not create a commit - just prepares changes
- Can be used multiple times before committing
- Only staged changes will be included in the commit

---

## git commit

**Purpose:** Save staged changes to the repository history with a descriptive message.

**Usage:**
```bash
git commit -m "commit message"
```

**Examples:**
```bash
# Commit with a message
git commit -m "Add new feature to dashboard"

# Commit with a detailed message
git commit -m "Fix login bug" -m "The login form was not validating email addresses correctly. Added regex validation."

# Commit all tracked files (skip git add)
git commit -am "Update documentation"

# Amend the last commit
git commit --amend -m "Updated commit message"

# Commit with multiline message
git commit
# This opens your default editor for a detailed message
```

**Best Practices:**
- Write clear, concise commit messages
- Use present tense ("Add feature" not "Added feature")
- First line should be 50 characters or less
- Explain what and why, not how
- Reference issue numbers when applicable

---

## git push

**Purpose:** Upload local commits to a remote repository.

**Usage:**
```bash
git push <remote> <branch>
```

**Examples:**
```bash
# Push to the default remote and branch
git push

# Push to origin remote, main branch
git push origin main

# Push and set upstream branch
git push -u origin feature-branch

# Push all branches
git push --all

# Push tags
git push --tags

# Force push (use with caution!)
git push --force origin main
```

**What it does:**
- Sends your local commits to the remote repository
- Updates the remote branch with your changes
- Requires proper authentication/permissions
- May be rejected if remote has changes you don't have locally

**Common scenarios:**
```bash
# First time pushing a new branch
git push -u origin new-branch

# Regular push after commits
git commit -m "Add changes"
git push
```

---

## git pull

**Purpose:** Download and integrate changes from a remote repository.

**Usage:**
```bash
git pull <remote> <branch>
```

**Examples:**
```bash
# Pull from the default remote and branch
git pull

# Pull from origin remote, main branch
git pull origin main

# Pull with rebase instead of merge
git pull --rebase

# Pull from a specific remote
git pull upstream main

# Pull and automatically stash/unstash local changes
git pull --autostash
```

**What it does:**
- Fetches changes from the remote repository
- Merges them into your current branch
- Combines `git fetch` + `git merge` operations
- May create a merge commit if there are conflicts

**Common workflow:**
```bash
# Before starting work, get latest changes
git pull

# Make your changes
# ... edit files ...

# Commit your changes
git add .
git commit -m "My changes"

# Pull again to get any new changes
git pull

# Push your commits
git push
```

---

## Complete Workflow Example

Here's a typical Git workflow combining these commands:

```bash
# 1. Clone a repository (first time only)
git clone https://github.com/username/project.git
cd project

# 2. Check status before starting work
git status

# 3. Pull latest changes
git pull

# 4. Make changes to files
echo "New content" >> README.md

# 5. Check what changed
git status

# 6. Add changes to staging area
git add README.md

# 7. Commit changes
git commit -m "Update README with new content"

# 8. Push to remote repository
git push
```

---

## Tips and Best Practices

1. **Commit often**: Make small, logical commits rather than large ones
2. **Pull before push**: Always pull latest changes before pushing
3. **Check status**: Use `git status` frequently to understand your repository state
4. **Write good messages**: Commit messages should explain why, not just what
5. **Use branches**: Create feature branches for new work
6. **Review before commit**: Use `git diff` to review changes before committing

---

## Common Issues and Solutions

### Issue: "Your branch is behind 'origin/main'"
```bash
# Solution: Pull the latest changes
git pull origin main
```

### Issue: "Updates were rejected because the tip of your current branch is behind"
```bash
# Solution: Pull and merge, then push again
git pull
git push
```

### Issue: Accidentally committed to wrong branch
```bash
# Solution: Create new branch from current state
git branch feature-branch
git reset --hard HEAD~1
git checkout feature-branch
```

### Issue: Want to undo last commit (keeping changes)
```bash
git reset --soft HEAD~1
```

### Issue: Want to discard all local changes
```bash
git reset --hard HEAD
```

---

## Additional Resources

- [Official Git Documentation](https://git-scm.com/doc)
- [Git Cheat Sheet](https://training.github.com/downloads/github-git-cheat-sheet.pdf)
- [Pro Git Book](https://git-scm.com/book/en/v2) (Free online)
