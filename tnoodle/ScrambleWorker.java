import org.worldcubeassociation.tnoodle.scrambles.Puzzle;
import org.worldcubeassociation.tnoodle.scrambles.PuzzleRegistry;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;

public final class ScrambleWorker {
    public static void main(String[] args) throws Exception {
        Puzzle scrambler = PuzzleRegistry.THREE.getScrambler();
        PrintWriter out = new PrintWriter(new OutputStreamWriter(System.out, StandardCharsets.UTF_8), true);
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        out.println("READY " + scrambler.getShortName());
        String line;
        while ((line = in.readLine()) != null) {
            line = line.trim();
            if (line.equals("quit")) break;
            if (line.isEmpty()) continue;
            int tab = line.indexOf('\t');
            String id = tab >= 0 ? line.substring(0, tab) : line;
            try {
                String scramble = scrambler.generateScramble();
                out.println(id + "\t" + scramble);
            } catch (Throwable t) {
                out.println(id + "\tERROR " + t.getClass().getSimpleName() + ": " + t.getMessage());
            }
        }
    }
}
