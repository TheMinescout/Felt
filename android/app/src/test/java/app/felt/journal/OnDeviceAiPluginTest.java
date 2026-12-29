package app.felt.journal;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

/**
 * The status vocabulary the web layer maps from. ML Kit's numbers must keep
 * their meaning: a download is not "not installed", and a failed check is not
 * "unavailable".
 */
public class OnDeviceAiPluginTest {

    @Test
    public void mapsEveryFeatureStatusToTheWebState() {
        assertEquals("available", OnDeviceAiPlugin.stateName(3));
        assertEquals("downloading", OnDeviceAiPlugin.stateName(2));
        assertEquals("downloadable", OnDeviceAiPlugin.stateName(1));
        assertEquals("unavailable", OnDeviceAiPlugin.stateName(0));
        assertEquals("error", OnDeviceAiPlugin.stateName(-1));
    }

    @Test
    public void namesTheActiveModelOnlyWhenTheSdkReportedOne() {
        assertEquals(" (nano-v4-fast)", OnDeviceAiPlugin.modelSuffix("nano-v4-fast"));
        assertEquals("", OnDeviceAiPlugin.modelSuffix(null));
        assertEquals("", OnDeviceAiPlugin.modelSuffix(""));
    }
}
