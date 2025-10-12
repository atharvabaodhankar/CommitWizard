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
            const scm = vscode.scm;
            if (scm.inputBox) scm.inputBox.value = commitMessage;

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
    exec("git diff --staged", { cwd: folderPath }, (err, stdout, stderr) => {
      if (err) reject(err);
      else resolve(stdout.trim());
    });
  });
}

async function generateCommitMessage(diff: string): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY; // or Gemini key later
  if (!apiKey) throw new Error("API key not found in environment variables.");

  const prompt = `Generate a short, clear, and conventional commit message based on these changes:\n\n${diff}`;

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-3.5-turbo",
      messages: [{ role: "user", content: prompt }],
    }),
  });

  const data = (await response.json()) as any;
  return data.choices?.[0]?.message?.content?.trim() || "Update files";
}

export function deactivate() {}
