-- What the reader has made of the submarine: its name, and the parts from the
-- Workshop in the order they were chosen. How many choices there are is
-- calculated from the pages and never stored.
CREATE TABLE submarine (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    name TEXT CHECK (name = btrim(name) AND char_length(name) BETWEEN 1 AND 24),
    parts TEXT[] NOT NULL DEFAULT '{}' CHECK (array_position(parts, NULL) IS NULL)
);

INSERT INTO submarine DEFAULT VALUES;
