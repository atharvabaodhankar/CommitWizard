import * as vscode from "vscode";
import { exec } from "child_process";

export function activate(context: vscode.ExtensionContext) {
  let disposable = vscode.commands.registerCommand(
    "aiCommit.generate",
    async () => {
      const workspaceFolders = vscode.workspace.workspaceFolders;
      if (!workspaceFolders) {
        vscode.window.showErrorMessage("Open a project folder first!");
        return;
      }

      const folderPath = workspaceFolders[0].uri.fsPath;

      vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: "Generating commit message...",
          cancellable: false,
        },
        async () => {
          try {
            // 1. Get staged changes
            const diff = await getGitDiff(folderPath);
            if (!diff) {
              vscode.window.showErrorMessage("No staged changes found!");
              return;
            }

            // 2. Send diff to AI API
            const commitMessage = await generateCommitMessage(diff);

            // 3. Insert into Source Control input box
            const gitExtension =
              vscode.extensions.getExtension("vscode.git")?.exports;
            const git = gitExtension?.getAPI(1);
            if (git && git.repositories.length > 0) {
              git.repositories[0].inputBox.value = commitMessage;
            }

            vscode.window.showInformationMessage(
              "✅ Commit message generated!"
            );
          } catch (err: any) {
            vscode.window.showErrorMessage("Error: " + err.message);
          }
        }
      );
    }
  );

  context.subscriptions.push(disposable);
}

async function getGitDiff(folderPath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    exec("git diff --staged", { cwd: folderPath }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout.trim());
    });
  });
}

async function generateCommitMessage(diff: string): Promise<string> {
  const apiKey = "AIzaSyB9u03cFZ-uoqaWJsSI5TDG8O0J89mkC94";

  const prompt = `Based on these git changes, write a single line commit message using conventional commits format (like "feat: add new feature" or "fix: resolve bug"). Be concise:\n\n${diff}`;

  try {
    const { GoogleGenAI } = await import("@google/genai");
    const ai = new GoogleGenAI({ apiKey });
    
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });
    
    return response.text?.trim() || "Update files";
  } catch (error) {
    console.error("Error generating commit message:", error);
    throw error;
  }
}

export function deactivate() {}
