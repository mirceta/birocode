using Microsoft.Extensions.DependencyInjection;

namespace ClaudeWeb.Services.Network;

/// <summary>
/// The network keep-alive module (openspec wifi-keepalive): settings + journal in the data dir,
/// the <c>netsh</c> hands, and the one loop hosted in the harness process — so it survives a
/// harness restart the way every other loop does (it IS the harness) and is off until an
/// Operator enables it in Management → Settings.
/// </summary>
public static class NetworkModuleExtensions
{
    public static IServiceCollection AddNetworkModule(this IServiceCollection services)
    {
        services.AddSingleton(_ => new KeepAliveSettings(AppPaths.DataDir));
        services.AddSingleton(_ => new KeepAliveJournal(AppPaths.DataDir));
        services.AddSingleton<IWlanOps, NetshWlanOps>();
        services.AddSingleton<WifiKeepAliveService>();
        services.AddHostedService(sp => sp.GetRequiredService<WifiKeepAliveService>());
        return services;
    }
}
