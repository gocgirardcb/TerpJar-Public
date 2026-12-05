// TerpJar launcher — a tiny Windows exe that starts the app from this checkout.
// It rebuilds the UI first when dist/ is missing or older than the sources,
// then starts Electron and exits. Extra arguments are passed through to the
// app (e.g. --hub-tray). Compiled with the .NET Framework C# compiler that
// ships with Windows (C# 5), see launcher/build.ps1.

using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("TerpJar")]
[assembly: AssemblyProduct("TerpJar")]
[assembly: AssemblyDescription("TerpJar launcher")]

static class TerpJarLauncher
{
    const string Title = "TerpJar";

    [STAThread]
    static int Main(string[] args)
    {
        try
        {
            string root = FindRoot();
            if (root == null)
                return Fail("Could not find the TerpJar folder (package.json and electron\\main.mjs).\n" +
                            "Keep TerpJar.exe inside the TerpJar project folder.");

            string electron = Path.Combine(root, @"node_modules\electron\dist\electron.exe");
            if (!File.Exists(electron))
                return Fail("Electron is not installed.\nRun \"npm install\" in:\n" + root);

            if (NeedsBuild(root))
            {
                string log;
                if (!RunBuild(root, out log))
                    return Fail("Building TerpJar failed.\n\n" + Tail(log, 1500));
            }

            ProcessStartInfo psi = new ProcessStartInfo(electron, ". " + JoinArgs(args));
            psi.WorkingDirectory = root;
            psi.UseShellExecute = false;
            // Would make electron.exe behave as plain Node instead of opening the app.
            psi.EnvironmentVariables.Remove("ELECTRON_RUN_AS_NODE");
            Process.Start(psi);
            return 0;
        }
        catch (Exception ex)
        {
            return Fail(ex.Message);
        }
    }

    static int Fail(string message)
    {
        MessageBox.Show(message, Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
        return 1;
    }

    // The exe normally sits in the project root, but look a few levels up too.
    static string FindRoot()
    {
        DirectoryInfo dir = new DirectoryInfo(AppDomain.CurrentDomain.BaseDirectory);
        for (int i = 0; i < 4 && dir != null; i++, dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "package.json")) &&
                File.Exists(Path.Combine(dir.FullName, @"electron\main.mjs")))
                return dir.FullName;
        }
        return null;
    }

    static bool NeedsBuild(string root)
    {
        string built = Path.Combine(root, @"dist\index.html");
        if (!File.Exists(built)) return true;
        DateTime builtAt = File.GetLastWriteTimeUtc(built);

        if (File.GetLastWriteTimeUtc(Path.Combine(root, "index.html")) > builtAt) return true;
        if (File.GetLastWriteTimeUtc(Path.Combine(root, "package.json")) > builtAt) return true;
        if (File.Exists(Path.Combine(root, "vite.config.ts")) &&
            File.GetLastWriteTimeUtc(Path.Combine(root, "vite.config.ts")) > builtAt) return true;
        foreach (string name in new string[] { "src", "public" })
        {
            string dir = Path.Combine(root, name);
            if (!Directory.Exists(dir)) continue;
            foreach (string file in Directory.EnumerateFiles(dir, "*", SearchOption.AllDirectories))
                if (File.GetLastWriteTimeUtc(file) > builtAt) return true;
        }
        return false;
    }

    static bool RunBuild(string root, out string log)
    {
        StringBuilder output = new StringBuilder();
        ProcessStartInfo psi = new ProcessStartInfo("cmd.exe", "/d /c npm run build");
        psi.WorkingDirectory = root;
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;

        int exitCode = -1;
        using (Form splash = MakeSplash())
        using (Process build = new Process())
        {
            build.StartInfo = psi;
            DataReceivedEventHandler collect = delegate(object s, DataReceivedEventArgs e)
            {
                if (e.Data != null) lock (output) output.AppendLine(e.Data);
            };
            build.OutputDataReceived += collect;
            build.ErrorDataReceived += collect;
            build.Start();
            build.BeginOutputReadLine();
            build.BeginErrorReadLine();

            Thread waiter = new Thread(delegate()
            {
                build.WaitForExit();
                exitCode = build.ExitCode;
                try { splash.BeginInvoke(new MethodInvoker(splash.Close)); } catch { }
            });
            waiter.IsBackground = true;
            splash.Shown += delegate { waiter.Start(); };
            Application.Run(splash);
            waiter.Join();
        }
        log = output.ToString();
        return exitCode == 0;
    }

    static Form MakeSplash()
    {
        Form form = new Form();
        form.Text = Title;
        form.FormBorderStyle = FormBorderStyle.FixedToolWindow;
        form.ControlBox = false;
        form.StartPosition = FormStartPosition.CenterScreen;
        form.ClientSize = new Size(320, 90);
        form.TopMost = true;
        try { form.Icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location); } catch { }

        Label label = new Label();
        label.Text = "Updating TerpJar…";
        label.Font = new Font("Segoe UI", 10f);
        label.SetBounds(20, 14, 280, 24);

        ProgressBar bar = new ProgressBar();
        bar.Style = ProgressBarStyle.Marquee;
        bar.MarqueeAnimationSpeed = 30;
        bar.SetBounds(20, 48, 280, 16);

        form.Controls.Add(label);
        form.Controls.Add(bar);
        return form;
    }

    static string JoinArgs(string[] args)
    {
        StringBuilder sb = new StringBuilder();
        foreach (string arg in args)
        {
            if (sb.Length > 0) sb.Append(' ');
            sb.Append('"');
            int backslashes = 0;
            foreach (char c in arg)
            {
                if (c == '\\')
                {
                    backslashes++;
                }
                else if (c == '"')
                {
                    sb.Append('\\', backslashes * 2 + 1);
                    sb.Append('"');
                    backslashes = 0;
                }
                else
                {
                    if (backslashes > 0) sb.Append('\\', backslashes);
                    backslashes = 0;
                    sb.Append(c);
                }
            }
            if (backslashes > 0) sb.Append('\\', backslashes * 2);
            sb.Append('"');
        }
        return sb.ToString();
    }

    static string Tail(string text, int max)
    {
        text = text.Trim();
        return text.Length <= max ? text : "…" + text.Substring(text.Length - max);
    }
}
