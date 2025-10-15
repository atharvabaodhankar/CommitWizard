import * as vscode from "vscode";
import { exec } from "child_process";

export function activate(context: vscode.ExtensionContext) {
  // Command to generate commit message
  let generateDisposable = vscode.commands.registerCommand(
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
            let diff = await getGitDiff(folderPath);
            
            // If no staged changes, check for unstaged changes
            if (!diff) {
              const unstagedChanges = await getUnstagedChanges(folderPath);
              
              if (!unstagedChanges) {
                vscode.window.showErrorMessage("No changes found to commit!");
                return;
              }
              
              // Ask user if they want to stage all changes
              const stageChoice = await vscode.window.showQuickPick(
                ["Stage all changes", "Cancel"], 
                {
                  placeHolder: "No staged changes found. Would you like to stage all changes?",
                  ignoreFocusOut: true
                }
              );
              
              if (stageChoice === "Stage all changes") {
                await stageAllChanges(folderPath);
                diff = await getGitDiff(folderPath);
                vscode.window.showInformationMessage("✅ All changes staged!");
              } else {
                return;
              }
            }

            const commitMessage = await generateCommitMessage(diff);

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

  // Command to set/update API key
  let setKeyDisposable = vscode.commands.registerCommand(
    "aiCommit.setApiKey",
    async () => {
      const apiKey = await vscode.window.showInputBox({
        prompt: "Enter your Gemini API Key",
        placeHolder: "AIzaSy...",
        password: true,
        ignoreFocusOut: true,
      });

      if (apiKey) {
        const config = vscode.workspace.getConfiguration("aiCommit");
        await config.update(
          "geminiApiKey",
          apiKey,
          vscode.ConfigurationTarget.Global
        );
        vscode.window.showInformationMessage("✅ API key saved successfully!");
      }
    }
  );

  context.subscriptions.push(generateDisposable, setKeyDisposable);
}

async function getGitDiff(folderPath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    exec("git diff --staged", { cwd: folderPath }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout.trim());
    });
  });
}

async function getUnstagedChanges(folderPath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    exec("git diff", { cwd: folderPath }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout.trim());
    });
  });
}

async function stageAllChanges(folderPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    exec("git add .", { cwd: folderPath }, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

async function getApiKey(): Promise<string> {
  // First check if API key is stored in settings
  const config = vscode.workspace.getConfiguration("aiCommit");
  let apiKey = config.get<string>("geminiApiKey");

  if (!apiKey) {
    // Prompt user for API key
    apiKey = await vscode.window.showInputBox({
      prompt: "Enter your Gemini API Key",
      placeHolder: "AIzaSy...",
      password: true,
      ignoreFocusOut: true,
    });

    if (!apiKey) {
      throw new Error("API key is required");
    }

    // Ask if user wants to save the key
    const saveKey = await vscode.window.showQuickPick(["Yes", "No"], {
      placeHolder: "Save API key for future use?",
      ignoreFocusOut: true,
    });

    if (saveKey === "Yes") {
      await config.update(
        "geminiApiKey",
        apiKey,
        vscode.ConfigurationTarget.Global
      );
      vscode.window.showInformationMessage("API key saved to settings");
    }
  }

  return apiKey;
}

async function generateCommitMessage(diff: string): Promise<string> {
  const apiKey = await getApiKey();

  const prompt = `Based on these git changes, write a single line commit message using conventional commits format (like "feat: add new feature" or "fix: resolve bug"). Be concise:\n\n${diff}`;

  try {
    const { GoogleGenerativeAI } = await import("@google/generative-ai");
    const genAI = new GoogleGenerativeAI(apiKey);

    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    const result = await model.generateContent(prompt);
    const response = result.response;
    const text = response.text();

    return text.trim() || "Update files";
  } catch (error) {
    console.error("Error generating commit message:", error);
    throw error;
  }
}

export function deactivate() {}
