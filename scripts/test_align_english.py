import unittest

import numpy as np
from align_english import ALPHABET, align, candidates, key, path


class TestAlignment(unittest.TestCase):
    def frames(self, sequence):
        matrix = np.full((len(sequence), 32), -20.0)
        for i, c in enumerate(sequence):
            matrix[i, ALPHABET.index(c)] = 0
        return matrix

    def test_repeat(self):
        self.assertEqual(path(self.frames("X_B_O_O_K_Y"), "BOOK"), [[2], [4], [6], [8]])
        self.assertIsNone(path(self.frames("OO"), "OO"))

    def test_offset(self):
        rows = [{"text": "A bee", "start": 12, "end": 12.5}]
        result = align(rows, self.frames("__A_|_B_E_E___"), 12)
        self.assertEqual(result[0]["words"][0]["first"], 12.04)
        self.assertEqual(result[0]["words"][1]["last"], 12.22)
        self.assertFalse(candidates(rows, result))

    def test_unaligned(self):
        rows = [{"text": "123", "start": 1, "end": 2}]
        report = align(rows, self.frames("___"))
        self.assertIn("weak", report[0]["flags"])
        self.assertFalse(candidates(rows, report, True))

    def test_key(self):
        self.assertEqual(key("A B."), key("a, b!"))
        self.assertNotEqual(key("A B"), key("ab"))


if __name__ == "__main__":
    unittest.main()
